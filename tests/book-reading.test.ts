import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { IDBFactory } from "fake-indexeddb";
import { getSavedArticles, saveArticle } from "../lib/articles";
import { writeStoredArticles } from "../lib/articleStorage";
import { initializeLearningStorage, getLearningStorage, flushLearningStorage } from "../lib/learningStorage";
import { attachBookPopupLayout } from "../components/books/bookPopupLayout";
import { createRequire } from "node:module";
import React from "react";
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

test("scrolling the book or its margins leaves the chapter unchanged while clicking a margin navigates", async () => {
  const dom = new JSDOM("", { url: "https://context-reader.com" });
  const globals = { React, document: dom.window.document, window: dom.window };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const require = createRequire(import.meta.url);
  const css = require.extensions[".css"];
  try {
    Object.assign(globalThis, globals);
    require.extensions[".css"] = module => { module.exports = {}; };
    const { default: BookReader } = await import("../components/books/BookReader");
    const { render, fireEvent } = await import("@testing-library/react");
    const blocks: ImportedArticleBlock[] = [1, 2, 3].flatMap(n => [
      { id: "h" + n, type: "heading" as const, text: "Chapter " + n },
      { id: "p" + n, type: "paragraph" as const, text: "A short passage." },
    ]);
    const view = render(React.createElement(BookReader, {
      book: { title: "Book", siteName: "", url: "", text: "", blocks },
      owner: "guest", articleId: null, initialAnchor: null, onBack() {}, onPosition() {},
    }));
    try {
      const right = view.getByRole("button", { name: "点击右侧切换到下一章" });
      const left = view.getByRole("button", { name: "点击左侧切换到上一章" });
      fireEvent.click(right);
      const article = view.getByRole("article", { name: "书籍正文" });
      for (const target of [article, left, right]) {
        for (const [deltaX, deltaY] of [[200, 0], [-180, 0], [210, 90], [-90, -200], [0, 300]]) {
          assert.equal(fireEvent.wheel(target, { deltaX, deltaY, cancelable: true }), true);
          assert.ok(view.getByRole("heading", { name: "Chapter 2" }));
        }
      }
      fireEvent.click(left);
      assert.ok(view.getByRole("heading", { name: "Chapter 1" }));
    } finally { view.unmount(); }
  } finally {
    if (css) require.extensions[".css"] = css;
    else delete require.extensions[".css"];
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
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

test("popup results stay hidden through a stylesheet failure and reveal on retry without a second lookup", async () => {
  const dom = new JSDOM("", { url: "https://context-reader.com" });
  let calls = 0;
  const globals = { React, document: dom.window.document, window: dom.window,
    fetch: async () => { calls++; return Response.json({ translations: [{ id: "extension-selection", translation: "她很早就到了。" }] }); } };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  const require = createRequire(import.meta.url);
  const css = require.extensions[".css"];
  try {
    Object.assign(globalThis, globals);
    require.extensions[".css"] = module => { module.exports = {}; };
    const { default: BookLookup } = await import("../components/books/BookLookup");
    const { render, fireEvent } = await import("@testing-library/react");
    const view = render(React.createElement(BookLookup, {
      owner: "fixture", title: "Book", articleId: null, serial: 1,
      selected: { word: "She turned up early today.", mode: "translation", sentence: "She turned up early today.",
        previousSentence: "", nextSentence: "", rect: new dom.window.DOMRect() },
    }));
    try {
      const shadow = view.container.querySelector("div")!.shadowRoot!;
      const root = shadow.getElementById("root")!;
      const link = shadow.querySelector("link")!;
      assert.equal(root.style.display, "none");
      fireEvent.error(link);
      fireEvent.click(view.getByText("样式加载失败，点击重试"));
      assert.equal(root.style.display, "none");
      fireEvent.load(shadow.querySelector("link")!);
      assert.equal(root.style.display, "");
      assert.equal(calls, 1);
    } finally { view.unmount(); }
  } finally {
    if (css) require.extensions[".css"] = css;
    else delete require.extensions[".css"];
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
