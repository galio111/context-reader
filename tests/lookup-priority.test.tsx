import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { readingEntryForPaper, saveResearchWordToReading } from "../lib/researchServer";
import type { Entry } from "../lib/researchLibrary";

const row: Entry = {
  id: "one", paper: "paper", kind: "word", created_at: new Date().toISOString(),
  data: { text: "coating", detail: "涂层", sentence: "The coating is thin.",
    importedLearning: { usageNote: "指物体表面的一层材料。", sentenceTranslation: "涂层很薄。" } },
};

test("old stream and structured lookups both lead with save and usage", () => {
  Object.assign(globalThis, { React });
  const load = createRequire(import.meta.url);
  load.extensions[".css"] = () => {};
  const { ExplanationPanel } = load("../components/ExplanationPanel");
  for (const streamText of ["基础释义：涂层\n用法说明：表面材料", ""]) {
    const markup = renderToStaticMarkup(<ExplanationPanel explanation={readingEntryForPaper(row)}
      selectedContext={null} streamText={streamText} loading={false} error=""
      isInVocabulary={false} onAddToVocabulary={() => {}} />);
    assert.match(markup, /加入生词本.*用法说明.*基础释义/s);
  }
});

test("paper saves retain context, skip sentences and leave existing cards intact", async (t) => {
  process.env.SUPABASE_URL = "https://example.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  const entries: ReturnType<typeof readingEntryForPaper>[] = [];
  const requests = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.includes("merge_user_data_objects")) {
      const { p_user_id, p_objects } = JSON.parse(String(init.body));
      assert.equal(p_user_id, "owner");
      assert.equal(p_objects[0].kind, "vocabulary");
      entries.push(p_objects[0].payload);
      return Response.json([{ accepted: true }]);
    }
    assert.match(url, /user_id=eq.owner/);
    return Response.json(entries.map(payload => ({ payload })));
  });
  await saveResearchWordToReading("owner", row);
  await saveResearchWordToReading("owner", { ...row, id: "two" });
  await saveResearchWordToReading("owner", { ...row, data: { ...row.data, entryKind: "sentence" } });
  assert.equal(requests.mock.callCount(), 3);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].sourceSentence, row.data.sentence);
  assert.equal(entries[0].usageNote, row.data.importedLearning?.usageNote);
});
