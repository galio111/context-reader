"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractSelection, type BrowserSelection } from "@/chrome-extension/src/context.mjs";
import { paginateBook } from "@/lib/bookPages";
import { getLearningStorage } from "@/lib/learningStorage";
import { updateArticleReadingState } from "@/lib/readingState";
import type { ImportedArticle } from "@/types/article";
import type { ReaderViewportAnchor } from "@/types/reader";
import { trackBookWheel } from "./bookWheel";
import styles from "./BookReader.module.css";

const transparencyKey = "context-reader:book-popup-transparency:v1";
const maxTransparency = 80;
const BookLookup = dynamic(() => import("./BookLookup"));
type Position = { left: number; top: number };
const clamp = (value: number, size: number, viewport: number) => Math.max(8, Math.min(value, viewport - size - 8));

interface Props {
  book: ImportedArticle;
  articleId: string | null;
  owner: string;
  initialAnchor: ReaderViewportAnchor | null;
  onBack: () => void;
  onPosition: (anchor: ReaderViewportAnchor) => void;
}

export default function BookReader({ book, articleId, owner, initialAnchor, onBack, onPosition }: Props) {
  const pages = useMemo(() => paginateBook(book.blocks), [book.blocks]);
  const chapters = useMemo(() => pages.flatMap((p, i) => i === 0 || pages[i - 1].chapter !== p.chapter
    ? [{ name: p.chapter, page: i }] : []), [pages]);
  const [number, setNumber] = useState(() => Math.min(pages.length - 1, initialAnchor?.blockId.startsWith("book-page-") ? initialAnchor.blockIndex : 0));
  const page = pages[number];
  const [lookup, setLookup] = useState<{ selected: BrowserSelection; serial: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const [transparency, setTransparency] = useState(0);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(transparencyKey));
      if (Number.isFinite(saved)) setTransparency(Math.max(0, Math.min(maxTransparency, saved)));
    } catch { /* Appearance controls still work without local storage. */ }
  }, []);
  const changeTransparency = (value: number) => {
    setTransparency(value);
    try { localStorage.setItem(transparencyKey, String(value)); } catch { /* Session-only preference. */ }
  };
  const [position, setPosition] = useState<Position>({ left: 8, top: 8 });
  const serial = useRef(0);
  const pageAreaRef = useRef<HTMLDivElement>(null);
  const wheelGesture = useMemo(trackBookWheel, []);
  const textRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const drag = useRef<Position | null>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastRange = useRef<Range | null>(null);

  const turn = useCallback((next: number) => {
    if (next < 0 || next >= pages.length || next === number) return;
    clearTimeout(pending.current);
    lastRange.current = null;
    document.getSelection()?.removeAllRanges();
    if (!pinned) setLookup(null);
    setNumber(next);
    textRef.current?.scrollTo(0, 0);
    const anchor = { blockId: "book-page-" + next, blockIndex: next, blockText: pages[next].paragraphs[0].slice(0, 120),
      top: 0, scrollY: 0, scrollRatio: next / Math.max(1, pages.length - 1) };
    onPosition(anchor);
    if (articleId && getLearningStorage().getItem("context-reader:local-account-owner:v1") === owner)
      updateArticleReadingState(articleId, { readingProgress: anchor });
  }, [articleId, owner, pages, number, onPosition, pinned]);

  useEffect(() => {
    const area = pageAreaRef.current;
    if (!area) return;
    const onWheel = (event: WheelEvent) => {
      const action = wheelGesture(event, area.clientWidth);
      if (action === "native") return;
      // Consume the momentum tail too, including at the first and last page.
      if (event.cancelable) event.preventDefault();
      if (action === "next") turn(number + 1);
      if (action === "previous") turn(number - 1);
    };
    area.addEventListener("wheel", onWheel, { passive: false });
    return () => area.removeEventListener("wheel", onWheel);
  }, [number, turn, wheelGesture]);

  useEffect(() => {
    const select = () => {
      const selection = document.getSelection();
      if (!selection?.rangeCount || selection.isCollapsed) return;
      const range = selection.getRangeAt(0);
      if (!textRef.current?.contains(range.startContainer) || !textRef.current.contains(range.endContainer)) return;
      const previous = lastRange.current;
      if (previous && range.startContainer === previous.startContainer && range.startOffset === previous.startOffset &&
          range.endContainer === previous.endContainer && range.endOffset === previous.endOffset) return;
      const selected = extractSelection(document);
      if (!selected) return;
      lastRange.current = selection.getRangeAt(0).cloneRange();
      if (!pinned) {
        const width = boxRef.current?.offsetWidth || Math.min(420, innerWidth - 16);
        const height = boxRef.current?.offsetHeight || Math.min(520, innerHeight * 0.65);
        setPosition({ left: clamp(selected.rect.left, width, innerWidth),
          top: clamp(selected.rect.bottom + 8 + height <= innerHeight ? selected.rect.bottom + 8 : selected.rect.top - height - 8, height, innerHeight) });
      }
      setLookup({ selected, serial: ++serial.current });
    };
    const schedule = (delay: number) => { clearTimeout(pending.current); pending.current = setTimeout(select, delay); };
    const pointerDown = (e: PointerEvent) => {
      if (boxRef.current && e.composedPath().includes(boxRef.current)) return;
      clearTimeout(pending.current);
      if (!pinned) { setLookup(null); lastRange.current = null; }
    };
    const pointerUp = (e: PointerEvent) => { if (e.button === 0 && textRef.current?.contains(e.target as Node)) schedule(0); };
    const selectionChange = () => {
      // Touch handles can finish by changing the native range without a pointerup.
      if (matchMedia("(pointer: coarse)").matches) schedule(350);
    };
    const keyUp = (e: KeyboardEvent) => { if (e.key === "Shift") schedule(0); };
    const keyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { clearTimeout(pending.current); setLookup(null); lastRange.current = null; return; }
      if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || boxRef.current?.contains(e.target as Node) ||
          (e.target as HTMLElement).closest("input,select,textarea,[contenteditable=true]") || !document.getSelection()?.isCollapsed) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); turn(number + (e.key === "ArrowLeft" ? -1 : 1)); }
    };
    const resize = () => { const box = boxRef.current; if (box) setPosition(p => ({ left: clamp(p.left, box.offsetWidth, innerWidth), top: clamp(p.top, box.offsetHeight, innerHeight) })); };
    document.addEventListener("pointerdown", pointerDown, true); document.addEventListener("pointerup", pointerUp);
    document.addEventListener("selectionchange", selectionChange); document.addEventListener("keyup", keyUp);
    document.addEventListener("keydown", keyDown); window.addEventListener("resize", resize);
    return () => {
      clearTimeout(pending.current); document.removeEventListener("pointerdown", pointerDown, true); document.removeEventListener("pointerup", pointerUp);
      document.removeEventListener("selectionchange", selectionChange); document.removeEventListener("keyup", keyUp);
      document.removeEventListener("keydown", keyDown); window.removeEventListener("resize", resize);
    };
  }, [pinned, number, turn]);

  return <main className={styles.reader}>
    <header className={styles.bar}><button type="button" onClick={onBack}>‹ 返回英语阅读</button><span>{book.title}</span>
      {chapters.length > 1 && <select aria-label="跳转章节" value={chapters.findLast(c => c.page <= number)?.page ?? 0}
        onChange={e => turn(Number(e.target.value))}>{chapters.map(c => <option key={c.page} value={c.page}>{c.name || "正文"}</option>)}</select>}
    </header>
    <div className={styles.paper}>
      <div className={styles.pageArea} ref={pageAreaRef}>
        <button type="button" className={styles.leftEdge} aria-label="点击左侧翻到上一页" disabled={number === 0}
          onClick={() => turn(number - 1)}><span aria-hidden="true">‹</span></button>
        <article lang="en" ref={textRef} className={styles.text} aria-label="书籍正文">
          {page?.chapter && <h1>{page.chapter}</h1>}
          {page?.paragraphs.map((p, i) => <p key={i}>{p}{"\n"}</p>)}
        </article>
        <button type="button" className={styles.rightEdge} aria-label="点击右侧翻到下一页" disabled={number === pages.length - 1}
          onClick={() => turn(number + 1)}><span aria-hidden="true">›</span></button>
      </div>
      <nav className={styles.pager} aria-label="书籍翻页">
        <button disabled={number <= 0} onClick={() => turn(number - 1)}>‹ 上一页</button>
        <span aria-live="polite">{number + 1} / {pages.length}</span>
        <button disabled={number >= pages.length - 1} onClick={() => turn(number + 1)}>下一页 ›</button>
      </nav>
    </div>
    {lookup && <section role="dialog" aria-label="Context Reader 划词解释" ref={boxRef} className={styles.popup}
      data-translucent={transparency > 0 || undefined}
      style={{ ...position, backgroundColor: `color-mix(in srgb, var(--paper) ${100 - transparency}%, transparent)` }}>
      <header className={styles.popupHeader} onPointerDown={e => {
        if ((e.target as HTMLElement).closest("button,label,input") || !boxRef.current) return;
        drag.current = { left: e.clientX - boxRef.current.offsetLeft, top: e.clientY - boxRef.current.offsetTop };
        e.currentTarget.setPointerCapture(e.pointerId);
      }} onPointerMove={e => {
        if (drag.current && boxRef.current) setPosition({ left: clamp(e.clientX - drag.current.left, boxRef.current.offsetWidth, innerWidth),
          top: clamp(e.clientY - drag.current.top, boxRef.current.offsetHeight, innerHeight) });
      }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <span className={styles.popupTitle}>Context Reader</span>
        <label className={styles.transparency}>
          <span>透明度</span>
          <input type="range" min="0" max={maxTransparency} step="5" value={transparency}
            aria-label="浮窗背景透明度" aria-valuetext={transparency + "%"} onChange={e => changeTransparency(e.target.valueAsNumber)} />
          <output aria-hidden="true">{transparency}%</output>
        </label>
        <button type="button" aria-pressed={pinned} title={pinned ? "取消固定弹窗位置" : "固定弹窗位置"} aria-label={pinned ? "取消固定弹窗位置" : "固定弹窗位置"} onClick={() => setPinned(v => !v)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3 21 8 17 9 15 15 9 9 15 7Z M9 9 6 12 12 18 15 15 M9 15 3 21" /></svg>
        </button><button type="button" aria-label="关闭解释" onClick={() => { setLookup(null); lastRange.current = null; }}>×</button>
      </header>
      <BookLookup selected={lookup.selected} serial={lookup.serial} owner={owner} title={book.title} articleId={articleId} />
    </section>}
  </main>;
}
