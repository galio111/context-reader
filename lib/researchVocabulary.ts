import type { Entry } from "./researchLibrary";
import type { VocabularyEntry } from "@/types/vocabulary";
import { documentSelectionMode } from "./documentSelection";

export function researchVocabularyEntry(row: Entry): VocabularyEntry {
  const { data } = row,
    saved = data.importedLearning ?? {};
  const sentence =
    (data.entryKind ?? saved.entryKind) === "sentence" ||
    (!data.importedLearning && documentSelectionMode(data.text) !== "lookup");
  return {
    word: data.text,
    lemma: data.text,
    phonetic: data.phonetic ?? "",
    partOfSpeech: "",
    contextMeaning: data.detail,
    basicMeaning: data.detail,
    sentenceTranslation: sentence ? data.detail : "",
    usageNote: "",
    collocation: "",
    exampleEnglish: "",
    exampleChinese: "",
    previousSentence: "",
    nextSentence: "",
    difficulty: "medium",
    shouldAddToVocabulary: true,
    createdAt: row.created_at,
    updatedAt: row.created_at,
    anki: {
      cardMode: "cloze_context",
      canMakeCloze: false,
      clozeSentence: "",
      contextCue: "",
      basicCue: "",
      frontPreview: "",
      backPreview: "",
    },
    ...saved,
    id: row.id,
    sourceSentence: sentence
      ? data.text
      : (saved.sourceSentence ?? data.sentence ?? ""),
    ...(sentence ? { entryKind: "sentence" as const } : {}),
  };
}
