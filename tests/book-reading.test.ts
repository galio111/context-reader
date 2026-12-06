import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { getSavedArticles, saveArticle } from "../lib/articles";
import { writeStoredArticles } from "../lib/articleStorage";
import { initializeLearningStorage, getLearningStorage, flushLearningStorage } from "../lib/learningStorage";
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

test("an older tab can drop the local book flag without losing book mode on reopening", async () => {
  const dom = new JSDOM("", { url: "https://context-reader.com" });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalEvent = globalThis.CustomEvent;
  Object.defineProperty(dom.window, "indexedDB", { value: new IDBFactory() });
  Object.defineProperty(globalThis, "window", { configurable: true, value: dom.window });
  globalThis.CustomEvent = dom.window.CustomEvent as typeof CustomEvent;
  try {
    await initializeLearningStorage();
    const text = "Echo.\n\nEcho.";
    const article = { title: "The Book", siteName: "", url: "", text, book: true as const,
      blocks: [0, 1].map(i => ({ id: String(i), type: "paragraph" as const, text: "Echo." })) };
    const [saved] = saveArticle(text, "", article);
    assert.match(saved.id, /^book-/);
    const legacy = { ...saved, importedArticle: { ...article, book: undefined } };
    writeStoredArticles(getLearningStorage(), [legacy]);
    const [reopened] = getSavedArticles();
    assert.equal(reopened.importedArticle?.book, true);
    assert.equal(reopened.importedArticle?.blocks.length, 2);
    await flushLearningStorage();
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
    globalThis.CustomEvent = originalEvent;
    dom.window.close();
  }
});
