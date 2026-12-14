import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { selectedLearningText } from "../components/learningSelection";

test("learning lookup completes partial words, translates sentences and leaves reading selections untouched", () => {
  const dom = new JSDOM(`<div data-learning-lookup><p>She <b>turned</b> up early today.</p>
    <button>play</button><div data-learning-lookup><p>nested example</p></div>
    <div data-learning-surface="reading">reading</div></div><article>outside</article>`);
  const {document, Range} = dom.window;
  Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect(0,0,30,12);
  const root = document.querySelector("div")!;
  const selection = document.getSelection()!;
  function select(selector: string, start = 0, end?: number) {
    const node = document.querySelector(selector)!;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (end) { range.setStart(node.firstChild!, start); range.setEnd(node.firstChild!, end); }
    selection.removeAllRanges(); selection.addRange(range);
    return selectedLearningText(root);
  }
  const word = select("b", 1, 4);
  assert.equal(word?.word, "turned");
  assert.equal(word?.sentence, "She turned up early today.");
  assert.equal(select("p")?.mode, "translation");
  for (const selector of ["article","button","div div p","[data-learning-surface]"]) {
    assert.equal(select(selector, 1, 3), null);
    assert.equal(selection.toString().length, 2);
  }
  selection.extend(document.querySelector("p")!.firstChild!, 1);
  assert.equal(selectedLearningText(root), null);
  dom.window.close();
});

test("review lookup mounts only inside the revealed answer, outside the prompt and hints", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile("components/StudyPanel.tsx", "utf8");
  const card = source.slice(source.indexOf("<article ref={questionSurface}"), source.indexOf("</article>", source.indexOf("<article ref={questionSurface}")));
  const answer = card.indexOf("<div data-learning-lookup");
  assert.ok(answer > card.indexOf("styles.prompt") && card.includes("styles.prompt"));
  assert.doesNotMatch(card.slice(0, answer), /LearningLookup|data-learning-lookup/);
  assert.match(card.slice(answer), /^<div [^>]*ref=\{answerBody\}[^>]*>\{visible && <LearningLookup/);
});
