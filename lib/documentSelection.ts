import type { ImportedArticle } from "@/types/article";
import type { WordContext } from "@/types/reader";
import { LATIN_PHRASE_PATTERN } from "./latinWords";
import { getSentenceSpans } from "./tokenizer";
import { cleanDocumentText } from "./documentUnicode";
import { pdfSelectionText } from "./pdfSelectionContext";

export function normalizeDocumentSelection(text: string): string {
  return cleanDocumentText(text).normalize("NFKC").replace(/([a-z])-\s*\n\s*([a-z]+)/g, (_, before, after) =>
    `${before}${/^(resistant|negative|positive|dependent|induced|responsive|activated|targeting|functionalized|associated|treated)\b/.test(after) ? "-" : ""}${after}`)
    .replace(/\s+/g, " ").trim();
}

export function documentSelectionMode(text: string): "ignore" | "lookup" | "translation" {
  if (!/\p{L}/u.test(text)) return "ignore";
  const words = text.match(/\p{L}[\p{L}\p{M}\d]*(?:[-'’][\p{L}\p{M}\d]+)*/gu) ?? [];
  return words.length <= 5 && LATIN_PHRASE_PATTERN.test(text) ? "lookup" : "translation";
}

export function expandDocumentWordEdges(text: string, start: number, end: number): [number, number] {
  for (const match of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:(?:[-'’]|-\s*\n\s*)[\p{L}\p{N}\p{M}]+)*/gu)) {
    const left = match.index!, right = left + match[0].length;
    if (start > left && start < right) start = left;
    if (end > left && end < right) end = right;
  }
  return [start, end];
}

/** Only deliberate native ranges: a single click never manufactures a lookup. */
export function readDocumentSelection(root: HTMLElement, article: ImportedArticle): WordContext | null {
  const selection = root.ownerDocument.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const pageElement = range.startContainer.parentElement?.closest<HTMLElement>("[data-document-page]");
  const layout = pageElement ? pdfSelectionText(range) : null;
  const samePage = pageElement?.contains(range.endContainer);
  const { text, entries } = layout ?? documentTextEntries(samePage ? pageElement! : root);
  const first = entries.find(e => e.node === range.startContainer);
  const last = entries.find(e => e.node === range.endContainer);
  if (!first || !last) return null;
  const [start, end] = expandDocumentWordEdges(text, first.start + range.startOffset, last.start + range.endOffset);
  if (end <= start) return null;
  const word = normalizeDocumentSelection(text.slice(start, end));
  if (documentSelectionMode(word) === "ignore") return null;
  const from = entries.find(e => e.start <= start && e.end > start);
  const to = entries.find(e => e.start < end && e.end >= end);
  if (from && to) {
    const expanded = root.ownerDocument.createRange();
    expanded.setStart(from.node, start - from.start); expanded.setEnd(to.node, end - to.start);
    if (!expanded.collapsed) { selection.removeAllRanges(); selection.addRange(expanded); }
    paintDocumentSelection(root, expanded.collapsed ? range : expanded);
  }
  const page = pageElement?.dataset.documentPage;
  if (page) {
    const resolved = layout
      ? documentSentenceAtOffset(text, start, end)
      : { sentence: word, previousSentence: "", nextSentence: "" };
    const sentence = resolved.sentence || word;
    const paragraphIndex = article.blocks.findIndex(block => block.id.startsWith(`doc-p${page}-`)
      && normalizeDocumentSelection(block.text ?? "").includes(sentence));
    return { word, ...resolved, sentence, paragraphIndex, tokenIndex: 0 };
  }
  const candidates = article.blocks;
  const nearby = normalizeDocumentSelection(text.slice(Math.max(0, start - 90), end + 90));
  const terms = nearby.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const matching = candidates.filter(b => normalizeDocumentSelection(b.text ?? "").toLowerCase().includes(word.toLowerCase()));
  const score = (value: string) => terms.reduce((n, term) => n + (value.toLowerCase().includes(term) ? 1 : 0), 0);
  matching.sort((a,b) => score(b.text ?? "") - score(a.text ?? ""));
  const block = matching[0];
  const index = block ? article.blocks.indexOf(block) : -1;
  const source = normalizeDocumentSelection(block?.text || text);
  // Select the actual sentence containing this occurrence, never paragraph one.
  const resolved = documentSentenceContext(source, word, nearby);
  return { word, ...resolved, paragraphIndex: index, tokenIndex: 0 };

}

function documentTextEntries(root: HTMLElement) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const entries: { node: Text; start: number; end: number }[] = [];
  let text = "", previousLine: Element | null = null;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.parentElement?.closest("style,script,[aria-hidden=true]")) continue;
    const line = node.parentElement?.closest("[data-pdf-line],.textLayer>span,p,td,h1,h2,h3") ?? null;
    if (previousLine && line !== previousLine) text += "\n";
    previousLine = line;
    entries.push({ node, start: text.length, end: text.length + node.length });
    text += node.data;
  }
  return { text, entries };
}

export function documentSentenceAtOffset(text: string, start: number, end: number) {
  // Scientific references can wrap before a supplement label such as Fig. S19.
  // Keep the source offsets and original punctuation for the submitted sentence.
  const boundaries = text.replace(/\b(?:figs?|eqs?|refs?|secs?|tabs?)\.(?=\s*(?:[[(]\s*)?(?:[a-z]\s*)?\d)/gi,
    abbreviation => abbreviation.slice(0, -1) + "·")
    // Genus initials are not sentence endings, including mixed italic runs.
    .replace(/\b[A-Z]\.(?=\s*[a-z][a-z-]{2,}\b)/g, abbreviation => abbreviation[0] + "·")
    // Some PDFs omit the space after a sentence period. Use a same-length
    // boundary shadow so native source offsets and punctuation stay intact.
    .replace(/(?<=[a-z]{2})\.(?=[A-Z][a-z])/g, "!");
  const spans = getSentenceSpans(boundaries);
  const sourceText = (span: typeof spans[number] | undefined) => span ? text.slice(span.start, span.end) : "";
  const index = spans.findIndex(span => span.start <= start && start < span.end);
  const lastIndex = spans.findIndex(span => span.start < end && end <= span.end);
  if (index < 0 || lastIndex < index) {
    return { sentence: normalizeDocumentSelection(text.slice(start, end)), previousSentence: "", nextSentence: "" };
  }
  return {
    sentence: normalizeDocumentSelection(text.slice(spans[index].start, spans[lastIndex].end)),
    previousSentence: normalizeDocumentSelection(sourceText(spans[index - 1])),
    nextSentence: normalizeDocumentSelection(sourceText(spans[lastIndex + 1])),
  };
}

export function selectDocumentWord(event: MouseEvent, root: HTMLElement, article: ImportedArticle): WordContext | null {
  const doc = root.ownerDocument;
  const hit = (event.target as Element)?.closest?.(".pdfGlyph");
  const caret = documentCaretAtPoint(root, event.clientX, event.clientY);
  const node = hit?.firstChild ?? caret?.startContainer;
  if (!node || node.nodeType !== node.TEXT_NODE || !root.contains(node) || !node.textContent?.length) return null;
  const offset = hit ? 0 : Math.min(caret!.startOffset, node.textContent.length - 1);
  const range = doc.createRange(); range.setStart(node, offset); range.setEnd(node, offset + 1);
  const selection = doc.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
  return readDocumentSelection(root, article);
}

export function documentCaretAtPoint(root: HTMLElement, x: number, y: number): Range | null {
  const doc = root.ownerDocument;
  const glyph = doc.elementFromPoint(x, y)?.closest(".pdfGlyph");
  if (glyph?.firstChild && root.contains(glyph)) {
    const rect = glyph.getBoundingClientRect(), range = doc.createRange();
    range.setStart(glyph.firstChild, x < rect.left + rect.width / 2 ? 0 : glyph.firstChild.textContent!.length);
    range.collapse(true); return range;
  }
  // Browser caret hit-testing snaps blank PDF gutters/margins to arbitrary
  // positioned DOM runs, sometimes several pages later. Freeze the last valid
  // endpoint in blank space; resume when the pointer reaches actual text.
  if (root.querySelector(".textLayer")) {
    const run = doc.elementFromPoint(x, y)?.closest(".textLayer span:not(.pdfGlyphLine)");
    if (!run || !root.contains(run)) return null;
    const bounds = run.getBoundingClientRect();
    // MouseEvent coordinates can round down while PDF spans retain fractional bounds.
    // The browser must already have hit this exact span; blank gutters still stop above.
    if (x < bounds.left - 1 || x > bounds.right + 1 || y < bounds.top - 1 || y > bounds.bottom + 1) return null;
  }
  const compatible = doc as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  let range = compatible.caretRangeFromPoint?.(x, y);
  if (!range) {
    const position = compatible.caretPositionFromPoint?.(x, y);
    if (position) { range = doc.createRange(); range.setStart(position.offsetNode, position.offset); range.collapse(true); }
  }
  if (!range || !root.contains(range.startContainer)) return null;
  if (!root.querySelector(".textLayer") && range.startContainer.nodeType === Node.TEXT_NODE) {
    const probe = range.cloneRange(), length = range.startContainer.textContent?.length ?? 0;
    if (!length) return null;
    const offset = Math.min(range.startOffset, length - 1);
    probe.setStart(range.startContainer, offset); probe.setEnd(range.startContainer, offset + 1);
    if (typeof probe.getClientRects === "function" && !Array.from(probe.getClientRects()).some(rect =>
      x >= rect.left - 4 && x <= rect.right + 4 && y >= rect.top - 2 && y <= rect.bottom + 2)) return null;
  }
  return range;
}

export function setDocumentDragRange(anchor: Range, focus: Range) {
  const range = anchor.cloneRange();
  if (anchor.compareBoundaryPoints(Range.START_TO_START, focus) <= 0) range.setEnd(focus.startContainer, focus.startOffset);
  else { range.setStart(focus.startContainer, focus.startOffset); range.setEnd(anchor.startContainer, anchor.startOffset); }
  const selection = range.startContainer.ownerDocument!.getSelection();
  const previous=selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (previous && previous.startContainer===range.startContainer && previous.endContainer===range.endContainer &&
      previous.startOffset===range.startOffset && previous.endOffset===range.endOffset) return;
  selection?.removeAllRanges(); selection?.addRange(range);
  const root = range.startContainer.parentElement?.closest<HTMLElement>("[data-document-selection-root]");
  if (root) paintDocumentSelection(root, range);
}

export function clearDocumentSelectionHighlight(root: HTMLElement) {
  root.querySelectorAll("[data-document-highlight]").forEach(node => node.remove());
}

function paintDocumentSelection(root: HTMLElement, selected: Range) {
  clearDocumentSelectionHighlight(root);
  // Walk the selected leaves once. A short drag should cost the same on page
  // two and page two hundred, without measuring unrelated text runs.
  const byPage=new Map<HTMLElement,Text[]>();
  const walker=root.ownerDocument.createTreeWalker(root,4);
  walker.currentNode=selected.startContainer;
  let current:Node|null=walker.currentNode;
  while(current){
    const page=current.parentElement?.closest<HTMLElement>(".textLayer")?.closest<HTMLElement>("[data-document-page]");
    if(page && current.nodeType===3){
      const nodes=byPage.get(page)??[];nodes.push(current as Text);byPage.set(page,nodes);
    }
    if(current===selected.endContainer || !selected.intersectsNode(current)) break;
    current=walker.nextNode();
  }
  for (const [page,nodes] of byPage) {
    const bounds = page.getBoundingClientRect();
    const scaleX = page.offsetWidth ? bounds.width / page.offsetWidth : 1;
    const scaleY = page.offsetHeight ? bounds.height / page.offsetHeight : scaleX;
    const boxes: { left: number; top: number; right: number; height: number }[] = [];
    for (const node of nodes) {
      const part = root.ownerDocument.createRange(); part.selectNodeContents(node);
      if (selected.startContainer === node) part.setStart(node, selected.startOffset);
      if (selected.endContainer === node) part.setEnd(node, selected.endOffset);
      if (part.collapsed) continue;
      for (const rect of part.getClientRects()) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        const last = boxes.at(-1);
        if (last && Math.abs(last.top - rect.top) < 1 && Math.abs(last.height - rect.height) < 1 && rect.left >= last.left && rect.left - last.right < 3) last.right = rect.right;
        else boxes.push({ left: rect.left, top: rect.top, right: rect.right, height: rect.height });
      }
    }
    const overlay = root.ownerDocument.createElement("div"); overlay.dataset.documentHighlight = "";
    overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2";
    for (const box of boxes) {
      const mark = root.ownerDocument.createElement("i");
      mark.style.cssText = `position:absolute;left:${(box.left-bounds.left)/scaleX}px;top:${(box.top-bounds.top)/scaleY}px;width:${(box.right-box.left)/scaleX}px;height:${box.height/scaleY}px;background:rgba(0,102,204,.25)`;
      overlay.append(mark);
    }
    page.append(overlay);
  }
}

export function documentSentenceContext(source: string, word: string, nearby = "") {
  const spans = getSentenceSpans(source);
  const matches = spans.map((span, index) => ({ span, index }))
    .filter(({ span }) => span.text.toLowerCase().includes(word.toLowerCase()));
  const tokens = nearby.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const score = (text: string) => tokens.reduce((n, token) => n + (text.toLowerCase().includes(token) ? 1 : 0), 0);
  matches.sort((a,b) => score(b.span.text) - score(a.span.text));
  const match = matches[0];
  if (!match) return { sentence: word, previousSentence: "", nextSentence: "" };
  return { sentence: match.span.text, previousSentence: spans[match.index - 1]?.text ?? "", nextSentence: spans[match.index + 1]?.text ?? "" };
}
