import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { extensionTranslationInput } from "../lib/browserExtensionSelection";

test("selection translation retries English output under one charge and rejects a second echo", async () => {
  const require = createRequire(import.meta.url);
  const undo: Array<() => void> = [];
  function replace(path: string, exports: object) {
    const id = require.resolve(path);
    const prior = require.cache[id];
    require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
    undo.push(() => { if (prior) require.cache[id] = prior; else delete require.cache[id]; });
  }
  let reservations = 0;
  const finishes: unknown[][] = [];
  const refunds: unknown[][] = [];
  const executions: Array<{ actionId: string; status: string }> = [];
  replace("../lib/usageGate", { gateUsage: async (_request: Request, options: { loginRequired: boolean }) => {
    assert.equal(options.loginRequired, true);
    return { actionId: "action-" + ++reservations, identity: { ownerKey: "owner" } };
  } });
  replace("../lib/accountStore", {
    finishUsage: async (...args: unknown[]) => { finishes.push(args); },
    refundUsage: async (...args: unknown[]) => { refunds.push(args); },
    recordUsageExecution: async (execution: typeof executions[number]) => { executions.push(execution); },
  });

  const selection = "We got there in time";
  const sentence = "We got there in time to see the launch.";
  const requests: Array<{ prompt: string; input: { target: { id: string; text: string }[]; context: string } }> = [];
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  process.env.DEEPSEEK_API_KEY = "test-key";
  globalThis.fetch = async (_url, init) => {
    const { messages } = JSON.parse(String(init?.body));
    const input = JSON.parse(messages[1].content);
    requests.push({ prompt: messages[0].content, input });
    const translation = requests.length === 2 ? "我们及时赶到了那里" : selection.toLowerCase();
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      translations: [{ id: input.target[0].id, translation }],
    }) } }] });
  };
  try {
    const { POST } = await import("../app/api/translate-article/route");
    const request = (body: unknown) => POST(new Request("https://context-reader.com/api/translate-article", {
      method: "POST", body: JSON.stringify(body),
    }));
    const selected = extensionTranslationInput({ text: selection, sentence });
    const first = await request(selected);
    assert.equal(first.status, 200);
    assert.equal((await first.json()).translations[0].translation, "我们及时赶到了那里");
    assert.deepEqual(finishes, [["action-1", "succeeded"]]);
    assert.equal(reservations, 1);
    assert.deepEqual(requests.map(r => r.input), Array(2).fill({
      target: [{ id: "extension-selection", text: selection }], context: sentence,
    }));
    assert.match(requests[0].prompt, /简体中文/);
    assert.match(requests[1].prompt, /此前结果缺少中文/);

    const repeatedEcho = await request(selected);
    assert.equal(repeatedEcho.status, 502);
    assert.equal((await repeatedEcho.json()).code, "provider_selection_untranslated");
    assert.deepEqual(refunds, [["action-2", "failed", "translation_failed"]]);
    assert.equal(reservations, 2);
    assert.deepEqual(executions.map(({ actionId, status }) => [actionId, status]), [
      ["action-1", "failed"], ["action-1", "succeeded"], ["action-2", "failed"], ["action-2", "failed"],
    ]);

    const article = await request({ blocks: [{ id: "heading-1", type: "heading", text: "NASA" }] });
    assert.equal(article.status, 200);
    assert.doesNotMatch(requests[4].prompt, /此前结果缺少中文/);
    assert.equal(requests.length, 5);
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
    undo.reverse().forEach(restore => restore());
  }
});
