import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

test("book questions retain the full translated passage and previous answer without enabling search", async () => {
  const require = createRequire(import.meta.url);
  const undo: Array<() => void> = [];
  function replace(path: string, exports: object) {
    const id = require.resolve(path);
    const prior = require.cache[id];
    require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
    undo.push(() => { if (prior) require.cache[id] = prior; else delete require.cache[id]; });
  }
  let reservations = 0;
  replace("../lib/usageGate", { gateUsage: async (_: Request, options: { loginRequired: boolean }) => {
    assert.equal(options.loginRequired, true);
    reservations++;
    return { actionId: "book-question" };
  } });
  replace("../lib/accountStore", { finishUsage: async () => {}, recordUsageExecution: async () => {}, refundUsage: async () => {} });
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  process.env.DEEPSEEK_API_KEY = "test-key";
  const messages: Array<Array<{ role: string; content: string }>> = [];
  globalThis.fetch = async (_url, init) => {
    messages.push(JSON.parse(String(init?.body)).messages);
    return Response.json({ choices: [{ message: { content: "他们在描述虚构的任务。" } }] });
  };
  try {
    const { POST } = await import("../app/api/ask-sentence/route");
    const selection = "The crew crossed the valley, watching the horizon. ".repeat(13) + "They found tracks!";
    const question = "这是什么任务？";
    const ask = (word: string, followup = false) => POST(new Request("https://context-reader.com/api/ask-sentence", {
      method: "POST", body: JSON.stringify({ word, sentence: word, previousSentence: "", nextSentence: "",
        question: followup ? "他们指谁？" : question, webSearch: true,
        history: followup ? [{ question, answer: "他们在描述虚构的任务。" }] : [] }),
    }));
    for (const invalid of ["", "?!", "word ".repeat(1001)]) assert.equal((await ask(invalid)).status, 400);
    assert.equal(reservations, 0);
    const first = await ask(selection);
    assert.equal(first.status, 200);
    assert.deepEqual((await first.json()).sources, []);
    assert.equal((await ask(selection, true)).status, 200);
    assert.equal((await ask("Ares")).status, 200);
    assert.equal(messages.length, 3);
    assert.equal(reservations, 3);
    assert.equal(JSON.parse(messages[0].at(-1)!.content).selectedText, selection);
    assert.deepEqual(messages[1].slice(1, -1), [
      { role: "user", content: question }, { role: "assistant", content: "他们在描述虚构的任务。" },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
    undo.reverse().forEach(restore => restore());
  }
});
