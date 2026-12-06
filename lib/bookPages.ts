import type { ImportedArticleBlock } from "@/types/article";

export interface BookPage {
  chapter: string;
  paragraphs: string[];
}

export function paginateBook(blocks: ImportedArticleBlock[], capacity = 950): BookPage[] {
  const pages: BookPage[] = [];
  let chapter = "", paragraphs: string[] = [], size = 0;
  const flush = () => {
    if (paragraphs.length) pages.push({ chapter, paragraphs });
    paragraphs = [];
    size = 0;
  };
  for (const block of blocks) {
    if (!block.text?.trim()) continue;
    if (block.type === "heading" || block.type === "subheading") {
      flush();
      chapter = block.text.trim();
      continue;
    }
    for (const line of block.text.split(/\n+/)) {
      let text = line.trim();
      if (size && size + text.length > capacity) flush();
      while (text.length > capacity) {
        const prefix = text.slice(0, capacity + 1);
        const sentence = [...prefix.matchAll(/[.!?][”’"']*\s+/gu)].at(-1);
        const sentenceEnd = sentence ? sentence.index! + sentence[0].length : 0;
        const space = prefix.lastIndexOf(" ");
        const end = sentenceEnd > capacity / 3 ? sentenceEnd : space > 0 ? space : capacity;
        paragraphs.push(text.slice(0, end).trimEnd());
        flush();
        text = text.slice(end).trimStart();
      }
      if (text) {
        paragraphs.push(text);
        size += text.length + 24;
      }
    }
  }
  flush();
  return pages;
}
