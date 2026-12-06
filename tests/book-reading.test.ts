import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { getSavedArticles, saveArticle } from "../lib/articles";
import { writeStoredArticles } from "../lib/articleStorage";
import { initializeLearningStorage, getLearningStorage, flushLearningStorage } from "../lib/learningStorage";
import { attachBookPopupLayout } from "../components/books/bookPopupLayout";
import { trackBookWheel } from "../components/books/bookWheel";
import { bookChapters, locateBookAnchor } from "../lib/bookPages";
import { preserveDocumentArticlePayload } from "../lib/documentArticleSync";
import type { ImportedArticleBlock } from "../types/article";

test("a whole chapter keeps long paragraphs, log entries, internal headings and repeated text in order", () => {
  const text = "One very long sentence. ".repeat(160).trim();
  const blocks: ImportedArticleBlock[] = [
    { id: "front", type: "paragraph", text: "Preface" },
    { id: "one", type: "heading", text: "Chapter 1" },
    { id: "long", type: "paragraph", text }, { id: "log", type: "subheading", text: "Log entry" },
    { id: "lines", type: "paragraph", text: "Echo.\n\nEcho." },
    { id: "two", type: "heading", text: "Chapter 2" }, { id: "end", type: "paragraph", text: "The end." },
  ];
  const chapters = bookChapters(blocks);
  assert.deepEqual(chapters.map(c => c.title), ["", "Chapter 1", "Chapter 2"]);
  assert.deepEqual(chapters[1].paragraphs.map(p => p.text), [text, "Log entry", "Echo.", "Echo."]);
  assert.equal(chapters[1].paragraphs[1].subheading, true);
  const anchor = { blockId: "book-paragraph:lines:1", blockIndex: 4, blockText: "Echo.", top: -6, scrollY: 400, scrollRatio: .3 };
  assert.deepEqual(locateBookAnchor(chapters, blocks, anchor), { chapter: 1, paragraph: 3, top: -6, atStart: false });
  assert.equal(bookChapters(blocks.slice(4,5)).length, 1);
  assert.deepEqual(bookChapters([]), []);
});

test("old page numbers resume at their original paragraph, including split and repeated passages", () => {
  const blocks: ImportedArticleBlock[] = [
    { id: "one", type: "heading", text: "Chapter 1" },
    { id: "long", type: "paragraph", text: "a".repeat(2100) },
    { id: "same1", type: "paragraph", text: "Echo. ".repeat(126).trim() },
    { id: "same2", type: "paragraph", text: "Echo. ".repeat(126).trim() },
    { id: "two", type: "heading", text: "Chapter 2" }, { id: "end", type: "paragraph", text: "End." },
  ];
  const chapters = bookChapters(blocks);
  const positions = [0,1,2,3,4,5].map(i => locateBookAnchor(chapters, blocks,
    { blockId: "book-page-" + i, blockIndex: i, blockText: "", top: 0, scrollY: 0, scrollRatio: 0 }));
  assert.deepEqual(positions.map(p => [p.chapter, p.paragraph]), [[0,0],[0,0],[0,0],[0,1],[0,2],[1,0]]);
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

test("one horizontal wheel gesture turns once while vertical scroll, zoom and selection stay native", () => {
  const wheel = trackBookWheel();
  const sample = { deltaMode: 0, buttons: 0, ctrlKey: false, altKey: false, metaKey: false };
  const move = (timeStamp: number, deltaX: number, deltaY: number, overrides = {}) =>
    wheel({ ...sample, timeStamp, deltaX, deltaY, ...overrides }, 700);
  assert.equal(move(0, 10, 1), "consume");
  assert.equal(move(16, 38, 3), "next");
  assert.equal(move(32, 75, 1), "consume");
  assert.equal(move(70, 6, 1), "consume");
  assert.equal(move(300, -3, 0, { deltaMode: 1 }), "previous");
  assert.equal(move(550, 1, 70), "native");
  assert.equal(move(580, 85, 0), "native");
  assert.equal(move(800, 1, 0, { deltaMode: 2, ctrlKey: true }), "native");
  assert.equal(move(820, 100, 0, { buttons: 1 }), "native");
  assert.equal(move(850, 1, 0, { deltaMode: 2 }), "next");
});

test("reopening a book lookup restores dragged and resized bounds even before the resize observer fires", () => {
  const dom = new JSDOM("", { url: "https://context-reader.com" });
  const view = dom.window;
  Object.defineProperty(view, "ResizeObserver", { value: class { observe() {} disconnect() {} } });
  function createBox() {
    const box = view.document.createElement("section");
    const header = view.document.createElement("header");
    header.setPointerCapture = () => {};
    box.append(header);
    view.document.body.append(box);
    Object.defineProperties(box, {
      offsetWidth: { get: () => Math.min(parseFloat(box.style.width) || 420, view.innerWidth - 16) },
      offsetHeight: { get: () => Math.min(parseFloat(box.style.height) || 520, view.innerHeight - 16) },
    });
    return { box, header };
  }
  try {
    const selection = { left: 0, right: 45, top: 10, bottom: 30 };
    const { box, header } = createBox();
    const close = attachBookPopupLayout(box, selection);
    for (const [type, x, y] of [["pointerdown", 10, 10], ["pointermove", 490, 210]] as const) {
      header.dispatchEvent(Object.assign(new view.MouseEvent(type, { clientX: x, clientY: y }), { pointerId: 1, isPrimary: true }));
    }
    box.style.width = "470px";
    box.style.height = "325px";
    close();
    box.remove();
    const { box: next } = createBox();
    const done = attachBookPopupLayout(next, { ...selection, left: 710, top: 500 });
    const bounds = () => [next.style.left, next.style.top, next.style.width, next.style.height];
    assert.deepEqual(bounds(), ["480px", "200px", "470px", "325px"]);
    Object.defineProperty(view, "innerWidth", { configurable: true, value: 370 });
    view.dispatchEvent(new view.Event("resize"));
    assert.equal(next.style.left, "8px");
    Object.defineProperty(view, "innerWidth", { configurable: true, value: 1024 });
    view.dispatchEvent(new view.Event("resize"));
    assert.deepEqual(bounds(), ["480px", "200px", "470px", "325px"]);
    done();
  } finally { view.close(); }
});
