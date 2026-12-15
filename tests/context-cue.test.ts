import test from "node:test";
import assert from "node:assert/strict";
import { contextCue, isContextGloss } from "../lib/contextCue";
import { normalizeAnkiInfo } from "../lib/ankiData";
import { explanationAsStreamText, explanationFromCompletedStream, mergeStreamDisplayIntoExplanation } from "../lib/explanationDisplay";

const context = { word: "abort", sentence: "NASA gave the order to abort." };
const note = "这里 abort 指中止正在进行的任务，不是“流产”。give the order to abort 就是下令中止。";
const old = { ...context, basicMeaning: "中止；流产", contextMeaning: note, usageNote: note };
const stream = [
  "原型：abort", "当前词音标：/əˈbɔːt/", "当前词音标归属：abort", "词性：动词", "难度：进阶",
  "基础释义：中止；流产", "当前语境含义：中止任务", "当前句子翻译：美国航天局下令中止任务。",
  "用法说明：" + note, "常见搭配：abort a mission（中止任务）", "英文例句：They aborted the test.", "例句中文翻译：他们中止了测试。",
].join("\n");

test("legacy review hints and previews never reveal the answer or repeat the lesson", () => {
  assert.equal(contextCue(old), "中止正在进行的任务");
  const card = normalizeAnkiInfo(old, context.sentence);
  assert.equal(card.contextCue, contextCue(old));
  assert.doesNotMatch(card.frontPreview, /abort/i);
  for (const text of ["AbOrT：中止", "这里 aborted 表示中止", "中止（ＡＢＯＲＴ）", "turn up 表示到场", "中止 abort"]) {
    assert.equal(isContextGloss(text), false);
    assert.doesNotMatch(contextCue({...old, contextMeaning:text}), /\p{Script=Latin}/u);
  }
  assert.equal(isContextGloss("中止任务", "中止任务"), false);
  assert.equal(contextCue({...old, contextMeaning:"中止任务"}), "中止任务");
});

test("a leaking stream cannot complete or overwrite a repaired Chinese meaning", () => {
  const good = explanationFromCompletedStream(stream, context)!;
  assert.equal(good.anki.contextCue, "中止任务");
  const leaking = stream.replace("当前语境含义：中止任务", "当前语境含义：" + note);
  assert.equal(explanationFromCompletedStream(leaking, context), null);
  const merged = mergeStreamDisplayIntoExplanation(good, leaking);
  assert.equal(merged.contextMeaning, "中止任务");
  assert.equal(merged.usageNote, note);
  assert.equal(explanationAsStreamText({...good, ...old}).split("\n")[6], "当前语境含义：中止正在进行的任务");
});

test("structured fallback repairs a duplicated lesson without changing the original usage note", async t => {
  const { explainWordWithDeepSeek } = await import("../lib/deepseek");
  const original = globalThis.fetch;
  const env = { ...process.env };
  t.after(() => { globalThis.fetch = original; process.env = env; });
  process.env.DEEPSEEK_API_KEY = "test-only";
  delete process.env.ZHIPU_API_KEY;
  const good = explanationFromCompletedStream(stream, context)!;
  let calls = 0;
  globalThis.fetch = async () => {
    const reply = ++calls === 1 ? { ...good, contextMeaning: note } : { contextMeaning: "中止任务" };
    return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
  };
  const { explanation } = await explainWordWithDeepSeek({ ...context, previousSentence: "", nextSentence: "" });
  assert.equal(calls, 2);
  assert.equal(explanation.contextMeaning, "中止任务");
  assert.equal(explanation.usageNote, note);
  assert.equal(explanation.anki.contextCue, "中止任务");
});
