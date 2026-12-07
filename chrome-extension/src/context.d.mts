import type { WordContext } from "../../types/reader";
export interface BrowserSelection extends Omit<WordContext, "paragraphIndex" | "tokenIndex"> {
  mode: "word" | "translation";
  rect: Pick<DOMRect, "top" | "left" | "right" | "bottom">;
}
export function extractSelection(document: Document, minimumTranslationWords?: number): BrowserSelection | null;
