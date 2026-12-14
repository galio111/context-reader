"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LookupResults } from "@/chrome-extension/src/LookupResults";
import { finishExtensionLookup } from "@/chrome-extension/src/lookupResult";
import type { BrowserSelection } from "@/chrome-extension/src/context.mjs";
import { extensionTranslationInput } from "@/lib/browserExtensionSelection";
import { createExplanationCacheKey, getLookupExplanation, setCachedExplanation } from "@/lib/cache";
import { flushLearningStorage, getLearningStorage } from "@/lib/learningStorage";
import { requestExplanation, requestExplanationStream } from "@/lib/readerExplanationRequest";
import { LookupQuotaError } from "@/lib/usagePresentation";
import { recordReaderLookup } from "@/lib/readerLookupEvents";
import { createStandaloneVocabularyEntry } from "@/lib/standaloneDictionary";
import { addVocabularyEntry, createVocabularyEntry } from "@/lib/vocabulary";
import type { DictionaryResult } from "@/types/dictionary";
import type { WordExplanation } from "@/types/reader";
import styles from "./BookReader.module.css";

interface Props {
  selected: BrowserSelection;
  owner: string;
  title: string;
  articleId: string | null;
}

async function post<T>(path: string, body: unknown, owner: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { method: "POST", signal, headers: {
    "Content-Type": "application/json", "X-Context-Account": owner,
  }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "查询暂时不可用，请重试。");
  return data;
}

function Result({ selected, owner, title, articleId }: Props) {
  const [version, retry] = useState(0);
  const [streamText, setStreamText] = useState("");
  const [explanation, setExplanation] = useState<WordExplanation | null>(null);
  const [dictionary, setDictionary] = useState<DictionaryResult | null>(null);
  const [translation, setTranslation] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retrySave, setRetrySave] = useState(false);
  const context = { ...selected, paragraphIndex: 0, tokenIndex: 0 };
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const ctx = { word: selected.word, sentence: selected.sentence, previousSentence: selected.previousSentence,
      nextSentence: selected.nextSentence, paragraphIndex: 0, tokenIndex: 0 };
    const isCurrent = () => !signal.aborted && getLearningStorage().getItem("context-reader:local-account-owner:v1") === owner;
    async function lookup() {
      setLoading(true); setError(""); setSaved(false); setRetrySave(false); setStreamText(""); setExplanation(null); setTranslation(""); setDictionary(null);
      if (selected.mode === "translation") {
        const body = extensionTranslationInput({ ...ctx, text: ctx.word });
        const data = await post<{ translations: { id: string; translation: string }[] }>("/api/translate-article", body, owner, signal);
        const text = data.translations?.find(item => item.id === "extension-selection")?.translation;
        if (!text) throw new Error("未取得完整译文，请重试。");
        if (isCurrent()) setTranslation(text);
      } else if (!ctx.sentence) {
        const result = await post<{ dictionary: DictionaryResult }>("/api/dictionary", { query: ctx.word }, owner, signal);
        if (isCurrent()) { setDictionary(result.dictionary); recordReaderLookup(owner, ctx, articleId, title, "generated"); }
      } else {
        const key = createExplanationCacheKey(ctx.word, ctx.sentence);
        const hit = version === 0 && getLookupExplanation(key);
        if (hit && isCurrent()) { setExplanation(hit); recordReaderLookup(owner, ctx, articleId, title, "cached"); return; }
        const action = crypto.randomUUID();
        let stream = "", complete = false;
        try {
          await requestExplanationStream(ctx, signal, chunk => {
            stream += chunk;
            if (!signal.aborted) setStreamText(stream);
          }, () => { complete = true; }, action, owner);
        } catch (error) {
          if (error instanceof LookupQuotaError || signal.aborted) throw error;
        }
        if (!isCurrent()) return;
        let result = finishExtensionLookup(ctx, null, stream, complete);
        if (!result) {
          const structured = await requestExplanation(ctx, signal, action, owner);
          if (!isCurrent()) return;
          result = finishExtensionLookup(ctx, structured, stream, false);
        }
        if (!result) throw new Error("未取得完整释义，请重试。");
        setExplanation(result.explanation); setStreamText(result.streamText);
        recordReaderLookup(owner, ctx, articleId, title, "generated");
        setCachedExplanation(key, result.explanation);
      }
    }
    void lookup().catch(e => { if (!signal.aborted) setError(e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : "查询失败，请稍后重试。"); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected, owner, title, articleId, version]);

  async function save() {
    if (saving || saved) return;
    setSaving(true); setError("");
    try {
      if (getLearningStorage().getItem("context-reader:local-account-owner:v1") !== owner) throw new Error("账号已变化，请重新查询。");
      if (translation) await post("/api/books/sentences", { original: selected.word, translation }, owner);
      else if (dictionary || explanation) {
        addVocabularyEntry(dictionary ? createStandaloneVocabularyEntry(dictionary) : createVocabularyEntry(explanation!, context));
        await flushLearningStorage();
      } else return;
      setSaved(true);
    } catch (e) { setError(e instanceof Error ? e.message : "保存失败，请重试。"); setRetrySave(true); }
    finally { setSaving(false); }
  }
  return <LookupResults {...{ context, explanation, dictionary, streamText, translation, error, loading,
    saved, saving, retrySave, save, setError }} webSearch={false} regenerate={() => retry(n => n + 1)} />;
}

// The extension stylesheet includes its own resets and Tailwind utilities.
// A shadow root keeps those rules and the book's typography independent.
export default function BookLookup({ serial, ...props }: Props & { serial: number }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const shadow = host.current.shadowRoot ?? host.current.attachShadow({ mode: "open" });
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = "/book-runtime/panel.css";
    const content = document.createElement("div"); content.id = "root";
    // Fetch and stream immediately, but never paint the unstyled shadow tree.
    content.style.display = "none";
    link.onload = () => { content.style.removeProperty("display"); };
    link.onerror = () => setFailed(true);
    shadow.replaceChildren(link, content);
    setRoot(content);
    return () => { link.onload = link.onerror = null; };
  }, []);
  function retryStyles() {
    const link = host.current?.shadowRoot?.querySelector("link");
    if (!link) return;
    setFailed(false);
    link.remove();
    host.current?.shadowRoot?.prepend(link);
  }
  return <>
    {failed && <button type="button" className={styles.retryStyles} onClick={retryStyles}>样式加载失败，点击重试</button>}
    <div className={styles.result} ref={host}>{root && createPortal(<Result key={serial} {...props} />, root)}</div>
  </>;
}
