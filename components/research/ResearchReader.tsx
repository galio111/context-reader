"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { DocumentReader } from "@/components/DocumentReader";
import { documentSelectionMode } from "@/lib/documentSelection";
import { documentPenPages, type DocumentPenRect } from "@/lib/documentPen";
import { selectionTranslationBlocks } from "@/components/DocumentSelectionTranslation";
import { PronunciationButtons } from "@/components/PronunciationButtons";
import type {
  Entry,
  Paper,
  ResearchNode,
  Settings,
} from "@/lib/researchLibrary";
import type { WordContext, WordExplanation } from "@/types/reader";
import { request, update, message } from "./client";
import { Dialog } from "./Dialog";
type Mode = "read" | "translate" | "underline" | "note";
type Selection = { context: WordContext; rects: DocumentPenRect[] };
export default function ResearchReader({
  node,
  settings,
  back,
  settingsOpen,
}: {
  node: ResearchNode;
  settings: Settings;
  back: () => void;
  settingsOpen: () => void;
}) {
  const [paper, setPaper] = useState<Paper | null>(null),
    [mode, setMode] = useState<Mode>("read"),
    [side, setSide] = useState<"notes" | "chat" | "lookup" | null>(null);
  const [selected, setSelected] = useState<WordContext | null>(null),
    [lookup, setLookup] = useState<{
      source: string;
      detail: string;
      phonetic: string;
      extra?: string;
    } | null>(null);
  const [lookupSentence, setLookupSentence] = useState("");
  const [note, setNote] = useState<Selection | null>(null),
    [noteText, setNoteText] = useState(""),
    [question, setQuestion] = useState(""),
    [pending, setPending] = useState("");
  const [saving, setSaving] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const lookupJob = useRef<AbortController | null>(null),
    area = useRef<HTMLDivElement>(null),
    chatEnd = useRef<HTMLDivElement>(null);
  const last = useRef(""),
    askLock = useRef(false),
    draftJob = useRef({ key: "", id: "" }),
    mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const c = new AbortController();
    setError("");
    request<Paper>("/api/research?paper=" + node.id, undefined, c.signal)
      .then(setPaper)
      .catch((e) => {
        if (!c.signal.aborted) setError(message(e));
      });
    return () => {
      mounted.current = false;
      c.abort();
      lookupJob.current?.abort();
    };
  }, [node.id, retry]);
  useEffect(() => {
    if (side === "chat") chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [paper?.entries.length, side, pending]);
  const notes = useMemo(
    () => paper?.entries.filter((e) => e.kind === "note") ?? [],
    [paper?.entries],
  );
  const marks = useMemo(
    () =>
      notes.map((n) => ({
        id: n.id,
        rects: n.data.rects ?? [],
        color: n.data.detail ? ("blue" as const) : ("red" as const),
      })),
    [notes],
  );
  function append(e: Entry) {
    setPaper((p) =>
      p && !p.entries.some((row) => row.id === e.id)
        ? { ...p, entries: [...p.entries, e] }
        : p,
    );
  }
  async function saveEntry(kind: "word" | "note", data: Entry["data"]) {
    const id = crypto.randomUUID();
    await update({ op: kind, id, paper: node.id, ...data });
    append({
      id,
      paper: node.id,
      kind,
      data,
      created_at: new Date().toISOString(),
    });
  }
  async function fetchLookup(context: WordContext) {
    const article = paper?.article;
    if (!article) return;
    lookupJob.current?.abort();
    const c = new AbortController();
    lookupJob.current = c;
    setLookup(null);
    setWorking(true);
    setLookupSentence(context.sentence);
    setError("");
    setSide("lookup");
    try {
      if (documentSelectionMode(context.word) === "lookup") {
        const { explanation: e } = await request<{
          explanation: WordExplanation;
        }>("/api/explain-word", context, c.signal);
        if (!c.signal.aborted)
          setLookup({
            source: context.word,
            detail: e.contextMeaning || e.basicMeaning,
            phonetic: e.phonetic,
            extra: [
              e.basicMeaning !== e.contextMeaning ? e.basicMeaning : "",
              e.usageNote,
              e.sentenceTranslation,
            ]
              .filter(Boolean)
              .join("\n\n"),
          });
      } else {
        const blocks = selectionTranslationBlocks(context.word, article),
          parts = [];
        for (const b of blocks) {
          const r = await request<{
            translations: { id: string; translation: string }[];
          }>(
            "/api/translate-article",
            { blocks: [b], contextBlocks: [b] },
            c.signal,
          );
          const text = r.translations?.find((t) => t.id === b.id)?.translation;
          if (!text) throw Error("译文不完整，请重试。");
          parts.push(text);
        }
        if (!c.signal.aborted)
          setLookup({
            source: context.word,
            detail: parts.join("\n\n"),
            phonetic: "",
          });
      }
    } catch (e) {
      if (!c.signal.aborted) setError(message(e));
    } finally {
      if (!c.signal.aborted) setWorking(false);
    }
  }
  function select(
    context: WordContext,
    modifier: boolean,
    geometry: () => DocumentPenRect[],
  ) {
    setSelected(context);
    if (modifier || mode === "translate") {
      void fetchLookup(context);
      return;
    }
    if (mode === "read") return;
    const rects = geometry();
    if (!rects.length) {
      setError("没有定位到这段文字，请重新拖选。");
      return;
    }
    const fingerprint = mode + JSON.stringify(rects);
    if (last.current === fingerprint) return;
    last.current = fingerprint;
    if (mode === "note") {
      setNote({ context, rects });
      setNoteText("");
    } else
      void saveEntry("note", { text: context.word, detail: "", rects }).catch(
        (e) => {
          last.current = "";
          setError(message(e));
        },
      );
  }
  function jump(e: Entry) {
    const r = e.data.rects?.[0],
      root = area.current;
    if (!r || !root) return;
    const frame = root.querySelector("iframe"),
      host = node.kind === "pdf" ? root : frame?.contentDocument?.body;
    const page =
      host && documentPenPages(host).find((p) => p.key === r.page)?.element;
    if (!page) return;
    const bounds = page.getBoundingClientRect(),
      scale =
        frame && frame.clientWidth
          ? frame.getBoundingClientRect().width / frame.clientWidth
          : 1;
    const top =
      node.kind === "pdf"
        ? bounds.top + bounds.height * r.y
        : frame!.getBoundingClientRect().top +
          (bounds.top + bounds.height * r.y) * scale;
    window.scrollBy({
      top: top - window.innerHeight * 0.35,
      behavior: "instant",
    });
    if (innerWidth < 800) setSide(null);
  }
  async function ask(text: string) {
    if (!text.trim() || askLock.current) return;
    askLock.current = true;
    setPending(text);
    setQuestion(text);
    setError("");
    try {
      const key = JSON.stringify([text, selected?.word]);
      if (draftJob.current.key !== key)
        draftJob.current = { key, id: crypto.randomUUID() };
      const id = draftJob.current.id;
      const data = await request<Entry["data"]>("/api/research/question", {
        id,
        paper: node.id,
        question: text.trim(),
        quote: selected?.word.slice(0, 12000) ?? "",
      });
      if (mounted.current) {
        append({
          id,
          paper: node.id,
          kind: "chat",
          data,
          created_at: new Date().toISOString(),
        });
        setQuestion("");
        draftJob.current = { key: "", id: "" };
      }
    } catch (e) {
      if (mounted.current) setError(message(e));
    } finally {
      askLock.current = false;
      if (mounted.current) setPending("");
    }
  }
  const captured = paper?.entries.some(
    (e) =>
      e.kind === "word" &&
      e.data.text === lookup?.source &&
      e.data.sentence === lookupSentence,
  );
  const keys: Record<string, string> = {
    Control: "Ctrl",
    Alt: "Alt",
    Meta: "⌘",
    Shift: "Shift",
  };
  const controls = (
    <>
      <select
        aria-label="阅读工具模式"
        value={mode}
        onChange={(e) => {
          setMode(e.target.value as Mode);
          last.current = "";
        }}
      >
        <option value="read">普通阅读</option>
        <option value="translate">划词翻译</option>
        <option value="underline">下划线</option>
        <option value="note">文字批注</option>
      </select>
    </>
  );
  return (
    <main className="research-reader">
      <header className="rs-dochead">
        <button onClick={back}>‹ 论文库</button>
        <span className={"rs-format " + node.kind}>
          {node.kind === "pdf" ? "PDF" : "W"}
        </span>
        <h1>{node.name}</h1>
        <button
          aria-pressed={side === "notes"}
          onClick={() => setSide(side === "notes" ? null : "notes")}
        >
          批注{notes.length ? " (" + notes.length + ")" : ""}
        </button>
        <button aria-label="阅读设置" onClick={settingsOpen}>
          ⚙
        </button>
      </header>
      <div className={"rs-desk" + (side ? " with-side" : "")}>
        <div className="rs-sheet" ref={area}>
          {paper ? (
            <DocumentReader
              article={paper.article}
              onLookup={(c) => void fetchLookup(c)}
              research={{
                shortcut: settings.shortcut,
                marks,
                controls,
                onSelect: select,
              }}
            />
          ) : (
            <p role="status">
              {error ? (
                <button onClick={() => setRetry((n) => n + 1)}>
                  重新打开论文
                </button>
              ) : (
                "正在读取论文…"
              )}
            </p>
          )}
        </div>
        {side && (
          <aside className="rs-inspector" aria-label="阅读侧栏">
            <header>
              <h2>
                {
                  { chat: "论文问答", notes: "我的批注", lookup: "划词翻译" }[
                    side
                  ]
                }
              </h2>
              <button aria-label="收起侧栏" onClick={() => setSide(null)}>
                ×
              </button>
            </header>
            {side === "chat" ? (
              <>
                <div className="rs-chats">
                  {paper?.entries
                    .filter((e) => e.kind === "chat")
                    .map((e) => (
                      <article key={e.id}>
                        <h3>{e.data.text}</h3>
                        <p>{e.data.detail}</p>
                      </article>
                    ))}
                  {pending && (
                    <article>
                      <h3>{pending}</h3>
                      <p role="status">正在阅读论文并组织回答…</p>
                    </article>
                  )}
                  <div ref={chatEnd} />
                </div>
                <div className="rs-prompts">
                  {settings.questions.map((q, i) => (
                    <button
                      key={i}
                      disabled={!!pending || !paper}
                      onClick={() => void ask(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void ask(question);
                  }}
                >
                  <label className="rs-sr" htmlFor="rs-question">
                    论文问题
                  </label>
                  <textarea
                    id="rs-question"
                    placeholder="问问这篇论文…"
                    rows={3}
                    maxLength={500}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        void ask(question);
                      }
                    }}
                  />
                  <button
                    className="rs-primary"
                    disabled={!paper || !!pending || !question.trim()}
                  >
                    发送问题
                  </button>
                </form>
              </>
            ) : side === "notes" ? (
              <div className="rs-notes">
                {!notes.length && (
                  <p>从工具栏选择「文字批注」或「下划线」，再拖选原文。</p>
                )}
                {notes.map((e) => (
                  <article key={e.id}>
                    <button className="rs-quote" onClick={() => jump(e)}>
                      {e.data.text}
                    </button>
                    {e.data.detail && <p>{e.data.detail}</p>}
                    <div>
                      <button onClick={() => jump(e)}>定位原文</button>
                      <button
                        onClick={() =>
                          void update({ op: "removeEntry", id: e.id })
                            .then(() => {
                              last.current = "";
                              setPaper((p) =>
                                p
                                  ? {
                                      ...p,
                                      entries: p.entries.filter(
                                        (v) => v.id !== e.id,
                                      ),
                                    }
                                  : p,
                              );
                            })
                            .catch((err) => setError(message(err)))
                        }
                      >
                        移除
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rs-lookup">
                {working ? (
                  <p role="status">正在翻译所选文字…</p>
                ) : lookup ? (
                  <>
                    <h3>{lookup.source}</h3>
                    {lookup.phonetic && (
                      <>
                        <p>{lookup.phonetic}</p>
                        <PronunciationButtons text={lookup.source} />
                      </>
                    )}
                    <p>{lookup.detail}</p>
                    {lookup.extra && <p>{lookup.extra}</p>}
                    <button
                      className="rs-primary"
                      disabled={saving || captured}
                      onClick={async () => {
                        setSaving(true);
                        try {
                          await saveEntry("word", {
                            text: lookup.source,
                            detail: lookup.detail,
                            phonetic: lookup.phonetic,
                            sentence: lookupSentence,
                          });
                        } catch (e) {
                          setError(message(e));
                        } finally {
                          setSaving(false);
                        }
                      }}
                    >
                      {captured ? "已收藏到专区" : "收藏到专区"}
                    </button>
                  </>
                ) : (
                  selected && (
                    <button onClick={() => void fetchLookup(selected)}>
                      重新翻译
                    </button>
                  )
                )}
              </div>
            )}
          </aside>
        )}
      </div>
      <footer className="rs-docfoot">
        <span>
          {mode === "read"
            ? "普通阅读"
            : mode === "note"
              ? "拖选文字添加批注"
              : mode === "underline"
                ? "拖选文字添加下划线"
                : "拖选文字即可翻译"}
        </span>
        <span>{keys[settings.shortcut]} + 划选翻译</span>
      </footer>
      {error && (
        <div role="alert" className="rs-toast">
          {error}
          <button onClick={() => setError("")} aria-label="关闭提示">
            ×
          </button>
        </div>
      )}
      <button
        className="rs-pet"
        aria-expanded={side === "chat"}
        aria-label="打开论文问答宠物"
        title="问问这篇论文"
        onClick={() => setSide(side === "chat" ? null : "chat")}
      >
        <span aria-hidden="true">🦉</span>
      </button>
      {note && (
        <Dialog
          title="添加文字批注"
          close={() => {
            setNote(null);
            last.current = "";
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await saveEntry("note", {
                  text: note.context.word,
                  detail: noteText.trim(),
                  rects: note.rects,
                });
                setNote(null);
                setSide("notes");
              } catch (err) {
                setError(message(err));
              } finally {
                setSaving(false);
              }
            }}
          >
            <blockquote>{note.context.word}</blockquote>
            <label>
              批注内容
              <textarea
                autoFocus
                rows={4}
                required
                maxLength={5000}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
              />
            </label>
            <button
              className="rs-primary"
              disabled={saving || !noteText.trim()}
            >
              保存批注
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        </Dialog>
      )}
    </main>
  );
}
