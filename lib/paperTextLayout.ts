import { documentCaretAtPoint } from "./documentSelection";

export type PaperBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
type Fragment = PaperBox & { node: Text };
const pageSelector = "[data-document-page], section.docx";

// Store page-relative geometry so ordinary scrolling does not invalidate a drag.
export function paperFragments(page: HTMLElement): Fragment[] {
  const doc = page.ownerDocument;
  const layer = page.matches("section.docx")
    ? page
    : page.querySelector(":scope > .textLayer, :scope > div > .textLayer");
  if (!layer) return [];
  const bounds = page.getBoundingClientRect();
  const result: Fragment[] = [];
  const walker = doc.createTreeWalker(layer, 4);
  const range = doc.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (
      !node.data.trim() ||
      node.parentElement?.closest(
        "style,script,[data-document-pen-layer],[data-document-highlight]",
      )
    )
      continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width > 0 && r.height > 0)
        result.push({
          node,
          left: r.left - bounds.left,
          right: r.right - bounds.left,
          top: r.top - bounds.top,
          bottom: r.bottom - bounds.top,
        });
    }
  }
  return result;
}

const distance = (v: number, lo: number, hi: number) =>
  Math.max(lo - v, 0, v - hi);

export function nearestFragment<T extends PaperBox>(
  runs: T[],
  x: number,
  y: number,
  anchorX?: number,
): T | undefined {
  let dy = Infinity;
  for (const r of runs) dy = Math.min(dy, distance(y, r.top, r.bottom));
  // Compare nearby baselines together. Two columns can be half a line out of phase.
  const band = runs.filter(
    (r) =>
      distance(y, r.top, r.bottom) <=
      dy + Math.min(9, (r.bottom - r.top) * 0.65),
  );
  const inText = band.some((r) => x >= r.left && x <= r.right);
  const sameSide =
    anchorX === undefined || inText
      ? []
      : band.filter((r) => (anchorX < x ? r.right <= x : r.left >= x));
  const candidates =
    sameSide.length && sameSide.some((r) => distance(x, r.left, r.right) < 60)
      ? sameSide
      : band;
  // At a ragged right edge, a glyph on the previous row (especially a
  // subscript) can be horizontally closer than the end of this row.
  let nearestRow = Infinity;
  for (const r of candidates)
    nearestRow = Math.min(nearestRow, distance(y, r.top, r.bottom));
  let best: T | undefined,
    score = Infinity;
  for (const r of candidates) {
    if (
      distance(y, r.top, r.bottom) >
      nearestRow + Math.min(2, (r.bottom - r.top) * 0.16)
    )
      continue;
    const value =
      distance(x, r.left, r.right) +
      2 * distance(y, r.top, r.bottom) +
      Math.abs(y - (r.top + r.bottom) / 2) * 0.12;
    if (value < score) {
      best = r;
      score = value;
    }
  }
  return best;
}

export function paperCaretGesture(root: HTMLElement) {
  let previous: HTMLElement | undefined,
    width = 0,
    height = 0,
    runs: Fragment[] = [];
  let anchorFraction: number | undefined;
  return (x: number, y: number): Range | null => {
    const doc = root.ownerDocument;
    const hit = documentCaretAtPoint(root, x, y);
    const direct = hit?.startContainer.nodeType === 3 ? hit : null;
    let page = (
      direct?.startContainer.parentElement ?? doc.elementFromPoint(x, y)
    )?.closest<HTMLElement>(pageSelector);
    if (!page || !root.contains(page)) {
      let closest = Infinity;
      page = null;
      for (const p of root.querySelectorAll<HTMLElement>(pageSelector)) {
        const b = p.getBoundingClientRect();
        const d = distance(y, b.top, b.bottom);
        if (d < closest && b.height > 0) {
          page = p;
          closest = d;
        }
        if (d === 0) break;
      }
    }
    if (!page) return direct;
    const bounds = page.getBoundingClientRect(),
      px = x - bounds.left;
    if (direct) {
      anchorFraction ??= px / bounds.width;
      return direct;
    }
    if (
      page !== previous ||
      width !== bounds.width ||
      height !== bounds.height ||
      !runs[0]?.node.isConnected
    ) {
      previous = page;
      width = bounds.width;
      height = bounds.height;
      runs = paperFragments(page);
    }
    const r = nearestFragment(
      runs,
      px,
      y - bounds.top,
      anchorFraction === undefined ? undefined : anchorFraction * bounds.width,
    );
    if (!r) return null;
    const left = r.left + bounds.left,
      right = r.right + bounds.left;
    const midY = (r.top + r.bottom) / 2 + bounds.top;
    // Ask the browser at the projected position inside that visual line (including wrapped DOCX text).
    const inset = Math.min(0.2, (right - left) / 3);
    const localX = Math.max(left + inset, Math.min(right - inset, x));
    const native = (
      doc as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      }
    ).caretRangeFromPoint?.(localX, midY);
    if (native?.startContainer === r.node) {
      anchorFraction ??= px / bounds.width;
      return native;
    }
    // Geometry also works when a line centre lies outside the viewport or another run overlaps it.
    const probe = doc.createRange();
    let lo = 0,
      hi = r.node.length;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      probe.setStart(r.node, m);
      probe.setEnd(r.node, m + 1);
      const c = probe.getBoundingClientRect();
      if (c.bottom <= midY || (c.top <= midY && (c.left + c.right) / 2 < x))
        lo = m + 1;
      else hi = m;
    }
    probe.setStart(r.node, lo);
    probe.collapse(true);
    anchorFraction ??= px / bounds.width;
    return probe;
  };
}

// Choose the closest free square around the anchor. Prefer the same baseline,
// including the column gutter and both adjoining margins when a line is dense.
export function freePinPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  size: number,
  obstacles: PaperBox[],
) {
  const gap = 2,
    clamp = (n: number, min: number, max: number) =>
      Math.max(min, Math.min(max, n));
  let best: { left: number; top: number } | undefined,
    cost = Infinity;
  const ys = [clamp(y, 0, height - size)];
  const nearby = obstacles.filter(
    (r) => r.bottom >= y - size * 3 && r.top <= y + size * 4,
  );
  for (const r of nearby)
    ys.push(
      clamp(r.top - size - gap, 0, height - size),
      clamp(r.bottom + gap, 0, height - size),
    );
  for (const top of new Set(ys)) {
    const verticalCost = 2.4 * Math.abs(top - y);
    if (verticalCost >= cost) continue;
    const row = obstacles.filter(
      (r) => r.top < top + size + gap && r.bottom > top - gap,
    );
    const xs = [clamp(x, 0, width - size), 0, width - size];
    for (const r of row) xs.push(r.left - size - gap, r.right + gap);
    for (const left of xs) {
      const c = Math.abs(left - x) + verticalCost;
      if (
        c >= cost ||
        left < 0 ||
        left + size > width ||
        row.some((r) => left < r.right + gap && left + size > r.left - gap)
      )
        continue;
      best = { left, top };
      cost = c;
    }
  }
  // A full-bleed page may genuinely have no free square inside it.
  return (
    best ?? {
      left: x < width / 2 ? -size : width,
      top: clamp(y, 0, height - size),
    }
  );
}
