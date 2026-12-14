import type { BrowserSelection } from "@/chrome-extension/src/context.mjs";

type Geometry = { left: number; top: number; width: number; height: number };
const storageKey = "context-reader:book-popup-geometry:v1";
let unsavedGeometry: Geometry | null = null;

function readGeometry(view: Window): Geometry | null {
  if (unsavedGeometry) return { ...unsavedGeometry };
  try {
    const value = JSON.parse(view.localStorage.getItem(storageKey) ?? "null");
    if (value && [value.left, value.top, value.width, value.height].every(Number.isFinite)
      && value.width > 0 && value.height > 0) return value;
    return null;
  } catch {
    return null;
  }
}

const fit = (position: number, size: number, viewport: number) =>
  Math.max(8, Math.min(position, viewport - size - 8));

export function attachBookPopupLayout(box: HTMLElement, selection: BrowserSelection["rect"]) {
  const header = box.querySelector("header")!;
  const view = box.ownerDocument.defaultView!;
  // Learning panels follow each selection, sharing only their size, never book coordinates.
  const learning = box.hasAttribute("data-lookup-popup");
  const sizeKey = "context-reader:learning-popup-size:v1";
  if (learning) {
    try {
      const size = JSON.parse(view.localStorage.getItem(sizeKey) ?? "null");
      if (size?.width >= 280 && size?.height >= 220) {
        box.style.width = Number(size.width) + "px";
        box.style.height = Number(size.height) + "px";
      }
    } catch { /* Use CSS defaults. */ }
  }
  const saved = learning ? null : readGeometry(view);
  const width = box.offsetWidth, height = box.offsetHeight;
  const geometry = saved ?? {
    width, height, left: fit(selection.left, width, view.innerWidth),
    top: fit(selection.bottom + 8 + height <= view.innerHeight ? selection.bottom + 8 : selection.top - height - 8, height, view.innerHeight),
  };
  let written = saved && JSON.stringify(saved);
  const remember = () => {
    if (learning) {
      try { view.localStorage.setItem(sizeKey, JSON.stringify({width: geometry.width, height: geometry.height})); } catch {}
      return;
    }
    const record = JSON.stringify(geometry);
    if (record === written) return;
    written = record;
    try {
      view.localStorage.setItem(storageKey, record);
      unsavedGeometry = null;
    } catch {
      unsavedGeometry = { ...geometry };
    }
  };
  const place = () => {
    box.style.left = fit(geometry.left, box.offsetWidth, view.innerWidth) + "px";
    box.style.top = fit(geometry.top, box.offsetHeight, view.innerHeight) + "px";
  };
  box.style.width = geometry.width + "px";
  box.style.height = geometry.height + "px";
  place();
  remember();

  // CSS resize writes the user's dimensions inline. CSS max-width/max-height
  // only constrain the displayed box, so a smaller viewport keeps the preference.
  const captureSize = () => {
    geometry.width = parseFloat(box.style.width);
    geometry.height = parseFloat(box.style.height);
  };
  let resizeTimer: number | undefined;
  const observer = new view.ResizeObserver(() => {
    captureSize();
    place();
    view.clearTimeout(resizeTimer);
    resizeTimer = view.setTimeout(remember, 150);
  });
  observer.observe(box);
  view.addEventListener("resize", place);

  let drag: { pointerId: number; x: number; y: number } | null = null;
  const start = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest("button,label,input")) return;
    const rect = box.getBoundingClientRect();
    drag = { pointerId: e.pointerId, x: e.clientX - rect.left, y: e.clientY - rect.top };
    header.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    geometry.left = fit(e.clientX - drag.x, box.offsetWidth, view.innerWidth);
    geometry.top = fit(e.clientY - drag.y, box.offsetHeight, view.innerHeight);
    place();
  };
  const finish = () => { drag = null; view.clearTimeout(resizeTimer); captureSize(); remember(); };
  header.addEventListener("pointerdown", start);
  header.addEventListener("pointermove", move);
  header.addEventListener("lostpointercapture", finish);
  view.addEventListener("pagehide", finish);
  return () => {
    finish();
    observer.disconnect();
    view.removeEventListener("resize", place);
    view.removeEventListener("pagehide", finish);
    header.removeEventListener("pointerdown", start);
    header.removeEventListener("pointermove", move);
    header.removeEventListener("lostpointercapture", finish);
  };
}
