import assert from "node:assert/strict";
import test from "node:test";
import { researchVocabularyEntry } from "../lib/researchVocabulary";
import type { Entry } from "../lib/researchLibrary";

const row: Entry = {
  id: "entry",
  paper: "paper",
  created_at: "2026-11-30",
  kind: "word",
  data: { text: "coating", detail: "涂层", sentence: "The coating is thin." },
};
test("imported learning fields and private record identity survive display", () => {
  const data = {
    ...row.data,
    importedLearning: {
      id: "old-id",
      basicMeaning: "覆盖层",
      usageNote: "表面层",
      exampleEnglish: "A thin coating.",
    },
  };
  const entry = researchVocabularyEntry({ ...row, data });
  assert.equal(entry.id, row.id);
  assert.equal(entry.basicMeaning, "覆盖层");
  assert.equal(entry.contextMeaning, row.data.detail);
  assert.equal(entry.sourceSentence, row.data.sentence);
  assert.equal(entry.exampleEnglish, "A thin coating.");
});
test("legacy selected passages and explicit good sentences display their selected text", () => {
  const data = {
    text: "The coating was tested under fixed conditions.",
    sentence: "The coating was tested under fixed conditions. Next sentence.",
    detail: "在固定条件下测试。",
  };
  for (const value of [data, { ...data, entryKind: "sentence" as const }]) {
    const entry = researchVocabularyEntry({ ...row, data: value });
    assert.equal(entry.entryKind, "sentence");
    assert.equal(entry.sourceSentence, data.text);
    assert.equal(entry.sentenceTranslation, data.detail);
  }
  assert.equal(researchVocabularyEntry(row).entryKind, undefined);
});
