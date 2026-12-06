import type { ImportedArticleBlock } from "@/types/article";
import type { ReaderViewportAnchor } from "@/types/reader";

export interface BookParagraph {
  id: string;
  blockIndex: number;
  text: string;
  subheading: boolean;
}

export interface BookChapter {
  title: string;
  paragraphs: BookParagraph[];
}

function paragraphId(block: ImportedArticleBlock, line: number) {
  return `book-paragraph:${block.id}:${line}`;
}

export function bookChapters(blocks: ImportedArticleBlock[]): BookChapter[] {
  const chapters: BookChapter[] = [];
  const hasHeadings = blocks.some(block => block.type === "heading" && block.text?.trim());
  let chapter: BookChapter = { title: "", paragraphs: [] };
  blocks.forEach((block, blockIndex) => {
    const text = block.text;
    if (!text?.trim()) return;
    if (block.type === "heading" || (!hasHeadings && block.type === "subheading")) {
      if (chapter.title || chapter.paragraphs.length) chapters.push(chapter);
      chapter = { title: text.trim(), paragraphs: [] };
      return;
    }
    text.split(/\n+/).forEach((raw, line) => {
      if (raw.trim()) chapter.paragraphs.push({
        id: paragraphId(block, line), blockIndex, text: raw.trim(), subheading: block.type === "subheading",
      });
    });
  });
  if (chapter.title || chapter.paragraphs.length) chapters.push(chapter);
  return chapters;
}

// Reproduce the old reader's 950-character boundaries only when opening an old bookmark.
// A page that started halfway through a long paragraph resumes at that paragraph.
function legacyParagraphId(blocks: ImportedArticleBlock[], wanted: number) {
  let page = -1, size = 0;
  let last = "";
  for (const block of blocks) {
    if (!block.text?.trim()) continue;
    if (block.type === "heading" || block.type === "subheading") { size = 0; continue; }
    for (const [line, raw] of block.text.split(/\n+/).entries()) {
      let text = raw.trim();
      if (size && size + text.length > 950) size = 0;
      while (text) {
        if (!size) {
          last = paragraphId(block, line);
          if (++page === wanted) return last;
        }
        if (text.length <= 950) { size += text.length + 24; break; }
        const prefix = text.slice(0, 951);
        const sentence = [...prefix.matchAll(/[.!?][”’"']*\s+/gu)].at(-1);
        const end = sentence ? sentence.index! + sentence[0].length : 0;
        const space = prefix.lastIndexOf(" ");
        text = text.slice(end > 950 / 3 ? end : space > 0 ? space : 950).trimStart();
        size = 0;
      }
    }
  }
  return last;
}

export function locateBookAnchor(chapters: BookChapter[], blocks: ImportedArticleBlock[], anchor: ReaderViewportAnchor | null) {
  const start = { chapter: 0, paragraph: 0, top: 0, atStart: true };
  if (!anchor) return start;
  const legacy = anchor.blockId.startsWith("book-page-");
  const id = legacy ? legacyParagraphId(blocks, anchor.blockIndex) : anchor.blockId;
  for (const [chapter, section] of chapters.entries()) {
    if (!legacy && id === `book-chapter:${chapter}`) return { ...start, chapter };
    const paragraph = section.paragraphs.findIndex(p => p.id === id);
    if (paragraph >= 0) return { chapter, paragraph, top: legacy ? 0 : anchor.top,
      atStart: paragraph === 0 && (legacy || anchor.scrollY === 0) };
  }
  return start;
}
