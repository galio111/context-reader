import { useLayoutEffect, useRef, useState } from "react";
import type { ImportedArticleBlock } from "@/types/article";
import type { ReaderViewportAnchor } from "@/types/reader";
import { locateBookAnchor, type BookChapter } from "@/lib/bookPages";
import { flushLearningStorage, getLearningStorage } from "@/lib/learningStorage";
import { updateArticleReadingState } from "@/lib/readingState";

export function useBookProgress(chapters: BookChapter[], blocks: ImportedArticleBlock[],
  initialAnchor: ReaderViewportAnchor | null, articleId: string | null, owner: string,
  onPosition: (anchor: ReaderViewportAnchor) => void) {
  // IndexedDB transactions can be interrupted by a tab closing. Keep a small,
  // owner-scoped bookmark until the matching reading-state write is durable.
  const recoveryKey = articleId ? `context-reader:book-resume:v1:${owner}:${articleId}` : "";
  const [recovery] = useState<ReaderViewportAnchor | null>(() => {
    if (!recoveryKey) return null;
    try {
      const raw = localStorage.getItem(recoveryKey);
      if (!raw) return null;
      const value = JSON.parse(raw);
      const prior = initialAnchor && "capturedAt" in initialAnchor ? Date.parse(String(initialAnchor.capturedAt)) : 0;
      if (typeof value.blockId !== "string" || !Number.isFinite(value.top) || !Number.isFinite(value.scrollY) ||
        !(Date.parse(value.capturedAt) > (prior || 0))) return null;
      return { blockId: value.blockId, blockText: "", blockIndex: 0, top: value.top, scrollY: value.scrollY, scrollRatio: 0 };
    } catch { return null; }
  });
  const [opening] = useState(() => locateBookAnchor(chapters, blocks, recovery ?? initialAnchor));
  const [number, setNumber] = useState(opening.chapter);
  const chapter = chapters[number];
  const textRef = useRef<HTMLElement>(null);
  const resume = useRef(opening);
  const saveNow = useRef<() => void>(() => {});
  const latestPosition = useRef(onPosition);
  useLayoutEffect(() => { latestPosition.current = onPosition; }, [onPosition]);

  useLayoutEffect(() => {
    const article = textRef.current;
    if (!article || !chapter) return;
    const nodes = article.querySelectorAll<HTMLElement>("[data-book-paragraph]");
    const saved = resume.current;
    const changingChapter = saved.chapter !== number;
    if (!changingChapter && !saved.atStart && nodes[saved.paragraph]) {
      const bounds = nodes[saved.paragraph].getBoundingClientRect();
      article.scrollTop += bounds.top - article.getBoundingClientRect().top - Math.max(saved.top, 1 - bounds.height);
    } else {
      article.scrollTop = 0;
    }
    let savedY = changingChapter || recovery ? -1 : article.scrollTop;
    let timer: ReturnType<typeof setTimeout>;
    const save = () => {
      clearTimeout(timer);
      const y = article.scrollTop;
      if (y === savedY || !article.isConnected) return;
      savedY = y;
      const top = article.getBoundingClientRect().top;
      let lo = 0, hi = nodes.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (nodes[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
        else hi = mid;
      }
      const i = Math.min(lo, nodes.length - 1);
      const paragraph = chapter.paragraphs[i];
      const fraction = y / Math.max(1, article.scrollHeight - article.clientHeight);
      const anchor = {
        blockId: paragraph?.id ?? `book-chapter:${number}`, blockIndex: paragraph?.blockIndex ?? 0,
        blockText: (paragraph?.text ?? chapter.title).slice(0, 120), top: nodes[i] ? nodes[i].getBoundingClientRect().top - top : 0,
        scrollY: y, scrollRatio: (number + fraction) / chapters.length,
      };
      resume.current = { chapter: number, paragraph: Math.max(0, i), top: anchor.top, atStart: y === 0 };
      latestPosition.current(anchor);
      if (!articleId || getLearningStorage().getItem("context-reader:local-account-owner:v1") !== owner) return;
      const progress = updateArticleReadingState(articleId, { readingProgress: anchor })?.readingProgress;
      if (!progress) return;
      const record = JSON.stringify({ blockId: anchor.blockId, top: anchor.top, scrollY: y, capturedAt: progress.capturedAt });
      try {
        localStorage.setItem(recoveryKey, record);
        void flushLearningStorage().then(() => {
          if (localStorage.getItem(recoveryKey) === record) localStorage.removeItem(recoveryKey);
        }).catch(() => {});
      } catch { /* Reading state still uses the account store when localStorage is unavailable. */ }
    };
    const scroll = () => { clearTimeout(timer); timer = setTimeout(save, 180); };
    const hidden = () => { if (document.hidden) save(); };
    saveNow.current = save;
    if (changingChapter || recovery) save();
    article.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      article.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", save);
    };
  }, [chapter, number, chapters.length, articleId, owner, recovery, recoveryKey]);

  return { number, chapter, changeChapter: setNumber, textRef, saveNow };
}
