"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { extractSelection, type BrowserSelection } from "@/chrome-extension/src/context.mjs";
import { bookChapters } from "@/lib/bookPages";
import { useBookProgress } from "./useBookProgress";
import type { ImportedArticle } from "@/types/article";
import type { ReaderViewportAnchor } from "@/types/reader";
import { attachBookPopupLayout } from "./bookPopupLayout";
import { trackBookWheel } from "./bookWheel";
import styles from "./BookReader.module.css";

const transparencyKey = "context-reader:book-popup-transparency:v1";
const maxTransparency = 80;
const BookLookup = dynamic(() => import("./BookLookup"));
interface Props {
  book: ImportedArticle;
  articleId: string | null;
  owner: string;
  initialAnchor: ReaderViewportAnchor | null;
  onBack: () => void;
  onPosition: (anchor: ReaderViewportAnchor) => void;
}

export default function BookReader({ book, articleId, owner, initialAnchor, onBack, onPosition }: Props) {
  const chapters = useMemo(() => bookChapters(book.blocks), [book.blocks]);
  const { number, chapter, changeChapter, textRef, saveNow } = useBookProgress(chapters, book.blocks, initialAnchor, articleId, owner, onPosition);
  const paragraphs = useMemo(() => chapter?.paragraphs.map(p => {
    const Tag = p.subheading ? "h2" : "p";
    return <Tag key={p.id} data-book-paragraph={p.id}>{p.text}{"\n"}</Tag>;
  }), [chapter]);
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
  const serial = useRef(0);
  const pageAreaRef = useRef<HTMLDivElement>(null);
  const wheelGesture = useMemo(trackBookWheel, []);
  const boxRef = useRef<HTMLElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastRange = useRef<Range | null>(null);

  useLayoutEffect(() => {
    if (lookup && boxRef.current) return attachBookPopupLayout(boxRef.current, lookup.selected.rect);
  }, [lookup]);

  const turn = useCallback((next: number) => {
    if (next < 0 || next >= chapters.length || next === number) return;
    clearTimeout(pending.current);
    lastRange.current = null;
    document.getSelection()?.removeAllRanges();
    if (!pinned) setLookup(null);
    changeChapter(next);
  }, [chapters.length, number, changeChapter, pinned]);

  useEffect(() => {
    const area = pageAreaRef.current;
    if (!area) return;
    const onWheel = (event: WheelEvent) => {
      const action = wheelGesture(event, area.clientWidth);
      if (action === "native") return;
      // Consume the momentum tail too, including at the first and last chapter.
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
    document.addEventListener("pointerdown", pointerDown, true); document.addEventListener("pointerup", pointerUp);
    document.addEventListener("selectionchange", selectionChange); document.addEventListener("keyup", keyUp);
    document.addEventListener("keydown", keyDown);
    return () => {
      clearTimeout(pending.current); document.removeEventListener("pointerdown", pointerDown, true); document.removeEventListener("pointerup", pointerUp);
      document.removeEventListener("selectionchange", selectionChange); document.removeEventListener("keyup", keyUp);
      document.removeEventListener("keydown", keyDown);
    };
  }, [pinned, number, turn, textRef]);

  return <main className={styles.reader}>
    <header className={styles.bar}><button type="button" onClick={() => { saveNow.current(); onBack(); }}>‹ 返回英语阅读</button><span>{book.title}</span>
      {chapters.length > 1 && <select aria-label="跳转章节" value={number}
        onChange={e => turn(Number(e.target.value))}>{chapters.map((c, i) => <option key={i} value={i}>{c.title || "正文"}</option>)}</select>}
    </header>
    <div className={styles.paper}>
      <div className={styles.pageArea} ref={pageAreaRef}>
        <button type="button" className={styles.leftEdge} aria-label="点击左侧切换到上一章" disabled={number === 0}
          onClick={() => turn(number - 1)}><span aria-hidden="true">‹</span></button>
        <article key={number} lang="en" ref={textRef} className={styles.text} aria-label="书籍正文">
          {chapter?.title && <h1>{chapter.title}</h1>}
          {paragraphs}
        </article>
        <button type="button" className={styles.rightEdge} aria-label="点击右侧切换到下一章" disabled={number >= chapters.length - 1}
          onClick={() => turn(number + 1)}><span aria-hidden="true">›</span></button>
      </div>
      <nav className={styles.pager} aria-label="章节导航">
        <button disabled={number <= 0} onClick={() => turn(number - 1)}>‹ 上一章</button>
        <span aria-live="polite">{chapters.length ? number + 1 : 0} / {chapters.length}</span>
        <button disabled={number >= chapters.length - 1} onClick={() => turn(number + 1)}>下一章 ›</button>
      </nav>
    </div>
    {lookup && <section role="dialog" aria-label="Context Reader 划词解释" ref={boxRef} className={styles.popup}
      data-translucent={transparency > 0 || undefined}
      style={{ backgroundColor: `color-mix(in srgb, var(--paper) ${100 - transparency}%, transparent)` }}>
      <header className={styles.popupHeader}>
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
