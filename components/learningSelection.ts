import { extractSelection } from "@/chrome-extension/src/context.mjs";
export const scope = "[data-learning-lookup]";
const excluded = "button,input,textarea,select,a,[contenteditable],[data-learning-surface=reading],[data-lookup-popup]";

export function selectedLearningText(root: Element) {
  const doc = root.ownerDocument;
  const selection = doc.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  for (const node of [range.startContainer, range.endContainer]) {
    const el = node.nodeType === 1 ? node as Element : node.parentElement;
    if (el?.closest(scope) !== root || el.closest(excluded)) return null;
  }
  return extractSelection(doc, 4);
}
