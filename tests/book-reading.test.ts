import assert from "node:assert/strict";
import test from "node:test";
import { paginateBook } from "../lib/bookPages";
import { preserveDocumentArticlePayload } from "../lib/documentArticleSync";
import type { ImportedArticleBlock } from "../types/article";

test("book pages keep every English word and punctuation mark and start chapters on fresh pages", () => {
  const body = ("What happened? An odd phrase, e.g. a 3.14-inch component, followed by a pause… ").repeat(50).trim();
  const blocks: ImportedArticleBlock[] = [
    { id: "1", type: "heading", text: "Chapter 1" }, { id: "2", type: "paragraph", text: body },
    { id: "3", type: "heading", text: "Chapter 2" }, { id: "4", type: "paragraph", text: "The end." },
  ];
  const pages = paginateBook(blocks, 120);
  assert.ok(pages.length > 10);
  assert.deepEqual(pages.slice(0,-1).flatMap(p => p.paragraphs).join(" ").split(/\s+/), body.split(/\s+/));
  assert.deepEqual(pages.at(-1), { chapter: "Chapter 2", paragraphs: ["The end."] });
});

test("article metadata changes from an older tab retain the book and all its text", () => {
  const prior = { body: "book body", importedArticle: { book: true, blocks: ["chapter"] } };
  assert.deepEqual(preserveDocumentArticlePayload({ title: "renamed" }, prior), { title: "renamed", ...prior });
});
