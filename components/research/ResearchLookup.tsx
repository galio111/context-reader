"use client";
import { useEffect, useState } from "react";
import { ExplanationPanel } from "@/components/ExplanationPanel";
import {
  DocumentSelectionTranslation,
  useDocumentSelectionTranslation,
} from "@/components/DocumentSelectionTranslation";
import {
  explanationAsStreamText,
  explanationFromCompletedStream,
  mergeStreamDisplayIntoExplanation,
} from "@/lib/explanationDisplay";
import {
  requestExplanation,
  requestExplanationStream,
} from "@/lib/readerExplanationRequest";
import { LookupQuotaError } from "@/lib/usagePresentation";
import { documentSelectionMode } from "@/lib/documentSelection";
import { researchVocabularyEntry } from "@/lib/researchVocabulary";
import { createVocabularyEntry } from "@/lib/vocabulary";
import type { ImportedArticle } from "@/types/article";
import type { WordContext, WordExplanation } from "@/types/reader";
import type { Entry } from "@/lib/researchLibrary";
import { message } from "./client";

export default function ResearchLookup({
  context,
  article,
  owner,
  entries,
  historyReady,
  save,
  cache,
}: {
  cache: Map<string, { word: WordExplanation; display: string }>;
  context: WordContext;
  article: ImportedArticle;
  owner: string;
  entries: Entry[];
  historyReady: boolean;
  save: (data: Entry["data"]) => Promise<void>;
}) {
  const passage = documentSelectionMode(context.word) !== "lookup";
  const translation = useDocumentSelectionTranslation(
    passage ? context : null,
    article,
    owner,
    false,
    true,
  );
  const [word, setWord] = useState<WordExplanation | null>(null),
    [display, setDisplay] = useState(""),
    [working, setWorking] = useState(false),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false),
    [retry, setRetry] = useState(0);
  const captured = entries.some(
    (e) =>
      e.kind === "word" &&
      e.data.text === context.word &&
      e.data.sentence === context.sentence,
  );
  const stored = entries.find(
    (e) =>
      e.kind === "word" &&
      e.data.text === context.word &&
      e.data.sentence === context.sentence &&
      e.data.importedLearning?.contextMeaning &&
      e.data.importedLearning?.basicMeaning,
  );
  useEffect(() => {
    setWord(null);
    setDisplay("");
    setError("");
    if (passage) return;
    const key = JSON.stringify([owner, context]),
      old = cache.get(key);
    if (old) {
      setWord(old.word);
      setDisplay(old.display);
      setWorking(false);
      return;
    }
    if (stored && !retry) {
      const saved = researchVocabularyEntry(stored);
      setWord(saved);
      setDisplay(explanationAsStreamText(saved));
      setWorking(false);
      return;
    }
    const ctrl = new AbortController(),
      id = crypto.randomUUID();
    setWorking(true);
    void (async () => {
      const streamed = await requestExplanationStream(
        context,
        ctrl.signal,
        (chunk) => {
          if (!ctrl.signal.aborted) setDisplay((t) => t + chunk);
        },
        () => {},
        id,
        owner,
      ).catch((err) => {
        if (err instanceof LookupQuotaError) throw err;
        return "";
      });
      if (ctrl.signal.aborted) return;
      let full = explanationFromCompletedStream(streamed, context),
        visible = streamed;
      if (!full) {
        const structured = await requestExplanation(
          context,
          ctrl.signal,
          id,
          owner,
        );
        full = streamed
          ? mergeStreamDisplayIntoExplanation(structured, streamed)
          : structured;
        visible = explanationAsStreamText(full);
      }
      if (ctrl.signal.aborted) return;
      cache.set(key, { word: full, display: visible });
      setWord(full);
      setDisplay(visible);
    })()
      .catch((err) => {
        if (!ctrl.signal.aborted) {
          setError(message(err));
          setDisplay("");
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setWorking(false);
      });
    return () => ctrl.abort();
  }, [context, owner, passage, retry, cache, stored]);
  async function collect() {
    if (!historyReady || saving || captured || !(word || translation.text))
      return;
    setSaving(true);
    try {
      await save({
        text: context.word,
        detail: word?.contextMeaning || word?.basicMeaning || translation.text,
        phonetic: word?.phonetic ?? "",
        sentence: context.sentence,
        ...(word
          ? { importedLearning: createVocabularyEntry(word, context) }
          : { entryKind: "sentence" }),
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }
  return passage ? (
    <div className="rs-passage">
      <DocumentSelectionTranslation context={context} result={translation} />
      {translation.text && !translation.loading && !translation.notice && (
        <button
          className="rs-primary"
          onClick={() => void collect()}
          disabled={!historyReady || captured || saving}
        >
          {captured ? "已收藏到好句" : "收藏到好句"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  ) : (
    <ExplanationPanel
      documentMode
      hideQuestion
      selectedContext={context}
      explanation={word}
      streamText={display}
      streaming={working}
      loading={working}
      error={error}
      isInVocabulary={captured}
      savingToVocabulary={saving}
      vocabularyPending={!historyReady}
      onAddToVocabulary={() => void collect()}
      onRegenerate={
        captured
          ? undefined
          : () => {
              cache.delete(JSON.stringify([owner, context]));
              setRetry((n) => n + 1);
            }
      }
    />
  );
}
