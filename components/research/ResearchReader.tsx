"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { DocumentReader } from "@/components/DocumentReader";
import dynamic from "next/dynamic";
import { LookupWindow, type LookupPlacement } from "./LookupWindow";
import { noteColor, ResearchPins } from "./ResearchPins";
import { ResearchColors } from "./ResearchColors";
import { annotationType } from "@/lib/researchLibrary";
import type { DocumentPenColor } from "@/lib/documentPen";
import { ResearchRibbon, type Mode } from "./ResearchRibbon";
import { ResearchPageTools } from "./ResearchPageTools";
const Lookup = dynamic(() => import("./ResearchLookup"), {
  ssr: false,
  loading: () => <p role="status">正在打开翻译…</p>,
});
import { documentPenPages, type DocumentPenRect } from "@/lib/documentPen";

import type {
  Entry,
  Paper,
  ResearchNode,
  Settings,
} from "@/lib/researchLibrary";
import type { WordContext } from "@/types/reader";
import { request, update, message } from "./client";

type Selection = { context: WordContext; rects: DocumentPenRect[] };
export default function ResearchReader({
  node,
  owner,
  active,
  compact,
  openWords,
  settings,
  back,
  settingsOpen,
}: {
  node: ResearchNode;
  owner: string;
  active: boolean;
  compact: boolean;
  openWords: () => void;
  settings: Settings;
  back: () => void;
  settingsOpen: () => void;
}) {
  const [paper, setPaper] = useState<Paper | null>(null),
    [mode, setMode] = useState<Mode>("read"),
    [side, setSide] = useState<"notes" | "chat" | "lookup" | null>(null);
  const [selected, setSelected] = useState<WordContext | null>(null);
  const [rail, setRail] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 800,
  );
  const [commentColor, setCommentColor] = useState<DocumentPenColor>("blue");
  const [lineColor, setLineColor] = useState<DocumentPenColor>("red");
  const [listType, setListType] = useState<"comment" | "underline">("comment");
  const color = mode === "underline" ? lineColor : commentColor;
  const setColor = mode === "underline" ? setLineColor : setCommentColor;
  const [anchor, setAnchor] = useState({ x: 24, y: 120 });
  const placement = useRef<LookupPlacement | null>(null);
  const pointer = useRef({ x: 24, y: 120 });
  const [noteHost, setNoteHost] = useState<HTMLDivElement | null>(null);
  const [pagesHost, setPagesHost] = useState<HTMLDivElement | null>(null),
    [statusHost, setStatusHost] = useState<HTMLDivElement | null>(null);
  const initial = useMemo(
    () =>
      node.document
        ? {
            title: node.name,
            siteName: node.kind.toUpperCase(),
            url: "",
            text: "",
            blocks: [],
            document: node.document,
          }
        : null,
    [node],
  );
  const article = paper?.article ?? initial;
  const wordCache = useRef(
    new Map<
      string,
      { word: import("@/types/reader").WordExplanation; display: string }
    >(),
  );
  useEffect(() => {
    const media = matchMedia("(min-width:800px)");
    const resize = () => setRail(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const invoker = useRef<HTMLElement | null>(null);
  function popup(next: typeof side) {
    invoker.current = document.activeElement as HTMLElement;
    setSide(next);
  }
  function closePopup() {
    setSide(null);
    invoker.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!side || !active) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
        setSide(null);
        invoker.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [side, active]);
  const [note, setNote] = useState<Selection | null>(null),
    [noteText, setNoteText] = useState(""),
    [question, setQuestion] = useState(""),
    [pending, setPending] = useState("");
  const [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const area = useRef<HTMLDivElement>(null),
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
    };
  }, [node.id, retry]);
  useEffect(() => {
    if (active && side === "chat")
      chatEnd.current?.scrollIntoView({ block: "nearest" });
  }, [paper?.entries.length, side, pending, active]);
  const notes = useMemo(
    () => paper?.entries.filter((e) => e.kind === "note") ?? [],
    [paper?.entries],
  );
  const comments = useMemo(
    () => notes.filter((e) => annotationType(e) === "comment"),
    [notes],
  );
  const lines = useMemo(
    () => notes.filter((e) => annotationType(e) === "underline"),
    [notes],
  );
  const listed = listType === "comment" ? comments : lines;
  const marks = useMemo(
    () =>
      notes.map((n) => ({
        id: n.id,
        rects: n.data.rects ?? [],
        color: noteColor(n),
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
  function select(
    context: WordContext,
    modifier: boolean,
    geometry: () => DocumentPenRect[],
  ) {
    if (note) return;
    setSelected(context);
    if (modifier || mode === "translate") {
      setAnchor({ ...pointer.current });
      popup("lookup");
      return;
    }
    if (mode === "read") return;
    if (!paper) {
      setError("批注正在载入，请稍后再划选。");
      return;
    }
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
      void saveEntry("note", {
        text: context.word,
        detail: "",
        annotationType: "underline",
        rects,
        color,
      }).catch((e) => {
        last.current = "";
        setError(message(e));
      });
  }
  async function remove(e: Entry) {
    try {
      await update({ op: "removeEntry", id: e.id });
      last.current = "";
      setPaper(
        (p) => p && { ...p, entries: p.entries.filter((v) => v.id !== e.id) },
      );
    } catch (err) {
      setError(message(err));
    }
  }
  const colorJobs = useRef(
    new Map<string, { pending: Promise<void>; saved: DocumentPenColor }>(),
  );
  function paintColor(id: string, color: DocumentPenColor) {
    setPaper(
      (p) =>
        p && {
          ...p,
          entries: p.entries.map((v) =>
            v.id === id ? { ...v, data: { ...v.data, color } } : v,
          ),
        },
    );
  }
  function recolor(e: Entry, next: DocumentPenColor) {
    const state = colorJobs.current.get(e.id) ?? {
      pending: Promise.resolve(),
      saved: noteColor(e),
    };
    colorJobs.current.set(e.id, state);
    paintColor(e.id, next);
    const pending = state.pending
      .then(async () => {
        await update({
          op: "noteColor",
          id: e.id,
          paper: node.id,
          color: next,
        });
        state.saved = next;
      })
      .catch((err) => {
        if (state.pending === pending) {
          paintColor(e.id, state.saved);
          setError(message(err));
        }
      });
    state.pending = pending;
    void pending.finally(() => {
      if (state.pending === pending) colorJobs.current.delete(e.id);
    });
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
    (root.closest(".wp-canvas") ?? window).scrollBy({
      top: top - window.innerHeight * 0.35,
      behavior: "instant",
    });
    setSide(null);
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
  const keys: Record<string, string> = {
    Control: "Ctrl",
    Alt: "Alt",
    Meta: "⌘",
    Shift: "Shift",
  };
  return (
    <main className="research-reader wp-reader">
      {!compact && (
        <ResearchRibbon
          mode={mode}
          change={(m) => {
            last.current = "";
            setMode(m);
            if (m === "note" || m === "underline") setSide(null);
          }}
          rail={rail}
          toggleRail={() => setRail((v) => !v)}
          back={back}
          settings={settingsOpen}
          words={openWords}
          notes={() => {
            setListType(mode === "underline" ? "underline" : "comment");
            popup("notes");
          }}
          chat={() => popup("chat")}
          focus={false}
          source={article?.document}
        />
      )}
      {!compact && (mode === "underline" || mode === "note") && (
        <div className="rp-colors">
          <ResearchColors
            color={color}
            label={mode === "underline" ? "新下划线颜色" : "新批注颜色"}
            disabled={false}
            onChange={setColor}
          />
        </div>
      )}
      <div className="wp-body">
        {rail && (
          <nav className="wp-rail" aria-label="页面导航">
            <header>
              <span>缩略图</span>
              <button aria-label="收起页面导航" onClick={() => setRail(false)}>
                ‹
              </button>
            </header>
            <div className="wp-pages" ref={setPagesHost} />
          </nav>
        )}
        <div className="wp-canvas" data-document-workspace>
          <div
            className="rs-sheet"
            ref={area}
            onPointerUpCapture={(e) => {
              pointer.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerDownCapture={(e) => {
              pointer.current = { x: e.clientX, y: e.clientY };
            }}
          >
            {article ? (
              <DocumentReader
                article={article}
                onLookup={(c) => {
                  setSelected(c);
                  popup("lookup");
                }}
                research={{
                  shortcut: settings.shortcut,
                  owner,
                  active,
                  marks,
                  openingText: node.openingText ?? undefined,
                  renderViewport: (view) => (
                    <ResearchPageTools
                      viewport={view}
                      rail={pagesHost}
                      footer={statusHost}
                    />
                  ),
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
            <ResearchPins
              area={area}
              entries={comments}
              noteHost={noteHost}
              active={active && !note}
              remove={remove}
              recolor={recolor}
            />
          </div>
        </div>
        {side === "lookup" && (
          <LookupWindow
            placement={placement}
            anchor={anchor}
            close={closePopup}
          >
            {selected && article ? (
              <Lookup
                cache={wordCache.current}
                context={selected}
                owner={owner}
                article={article}
                entries={paper?.entries ?? []}
                historyReady={!!paper}
                save={(data) => saveEntry("word", data)}
              />
            ) : (
              <p role="status">正在读取论文语境…</p>
            )}
          </LookupWindow>
        )}
        {side && side !== "lookup" && (
          <section
            className={"rs-inspector wp-popup wp-popup-" + side}
            role="dialog"
            aria-label={
              { chat: "论文问答", lookup: "划词翻译", notes: "我的批注" }[side]
            }
          >
            <header>
              <h2>
                {
                  { chat: "论文问答", notes: "我的批注", lookup: "划词翻译" }[
                    side
                  ]
                }
              </h2>
              <button aria-label="关闭浮窗" onClick={closePopup}>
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
                  <label className="rs-sr" htmlFor={"rs-question-" + node.id}>
                    论文问题
                  </label>
                  <textarea
                    id={"rs-question-" + node.id}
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
            ) : (
              <div className="rs-notes">
                <div className="rp-mark-types">
                  {(
                    [
                      ["comment", "文字批注", comments.length],
                      ["underline", "下划线", lines.length],
                    ] as const
                  ).map(([type, title, count]) => (
                    <button
                      key={type}
                      aria-pressed={listType === type}
                      onClick={() => setListType(type)}
                    >
                      {title} · {count}
                    </button>
                  ))}
                </div>
                {!listed.length && (
                  <p>
                    本篇还没有{listType === "comment" ? "文字批注" : "下划线"}。
                  </p>
                )}
                {listed.map((e) => (
                  <article key={e.id}>
                    <button className="rs-quote" onClick={() => jump(e)}>
                      {e.data.text}
                    </button>
                    {e.data.detail && <p>{e.data.detail}</p>}
                    <div>
                      <button onClick={() => jump(e)}>定位原文</button>
                      <ResearchColors
                        label={
                          listType === "underline" ? "线条颜色" : "批注颜色"
                        }
                        color={noteColor(e)}
                        disabled={false}
                        onChange={(c) => void recolor(e, c)}
                      />
                      <button onClick={() => void remove(e)}>
                        删除{e.data.detail ? "批注" : "下划线"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      <button
        className="rs-pet"
        aria-expanded={side === "chat"}
        aria-label="打开论文问答宠物"
        title="问问这篇论文"
        onClick={() => (side === "chat" ? closePopup() : popup("chat"))}
      >
        <span aria-hidden="true">🦉</span>
      </button>
      </div>
      {note && active && (
        <section className="rp-note-compose" role="dialog" aria-label="添加文字批注"
          onKeyDown={e=>{if(e.key==="Escape" && !saving){setNote(null);last.current="";}}}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                await saveEntry("note", {
                  text: note.context.word,
                  detail: noteText.trim(),
                  annotationType: "comment",
                  rects: note.rects,
                  color:commentColor,
                });
                setNote(null);
                last.current = "";
                setSide(null);
              } catch (err) {
                setError(message(err));
              } finally {
                setSaving(false);
              }
            }}
          >
            <ResearchColors
              color={commentColor}
              disabled={saving}
              onChange={setCommentColor}
            />
            <label>

              <textarea
                aria-label="批注内容" placeholder="写批注…"
                autoFocus
                rows={2}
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
            <button type="button" disabled={saving} onClick={()=>{setNote(null);last.current="";}}>取消</button>
            {error && <p role="alert">{error}</p>}
          </form>
        </section>
      )}
      <div className="rp-note-tray" ref={setNoteHost} />
      <footer className="rs-docfoot wp-status">
        <div className="wp-status-tools" ref={setStatusHost} />
        <div className="wp-status-hint">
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
        </div>
      </footer>
      {error && (
        <div role="alert" className="rs-toast">
          {error}{" "}
          {!paper && (
            <button onClick={() => setRetry((n) => n + 1)}>重新读取</button>
          )}
          <button onClick={() => setError("")} aria-label="关闭提示">
            ×
          </button>
        </div>
      )}


    </main>
  );
}
