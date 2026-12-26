"use client";

import type { CSSProperties } from "react";
// @ts-expect-error Shared with the JavaScript extension bundle.
import { normalizePreferences, rgba } from "@/chrome-extension/src/preferences.mjs";
import { PopupLookup as Lookup, PopupTransparency } from "./books/PopupLookup";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { scope, selectedLearningText } from "./learningSelection";
import type { BrowserSelection } from "@/chrome-extension/src/context.mjs";
import { attachBookPopupLayout } from "./books/bookPopupLayout";
import styles from "./books/BookReader.module.css";


const appearanceKey = "context-reader:learning-appearance:v1";
type Appearance = { background: string; text: string; accent: string; opacity: number };
function readAppearance(): Appearance {
  const night = typeof document !== "undefined" && document.documentElement.dataset.contextTheme === "night";
  const fallback = night ? {background:"#17272e", text:"#e8f1f3", accent:"#9ed2dc"} : {};
  try { return normalizePreferences(JSON.parse(localStorage.getItem(appearanceKey) || "null") ?? fallback); }
  catch { return normalizePreferences(fallback); }
}

export default function LearningLookup({ owner, title, onLookup }: { owner: string; title: string; onLookup?:()=>void }) {
  const notify = useRef(onLookup);
  notify.current=onLookup;
  const marker = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  const [settings, setSettings] = useState(false);
  const [prefs, setPrefs] = useState<Appearance>(readAppearance);
  const change = (next: Partial<Appearance>) => {
    const value = { ...prefs, ...next };
    setPrefs(value);
    try { localStorage.setItem(appearanceKey, JSON.stringify(value)); } catch {}
  };
  const serial = useRef(0);
  const [lookup, setLookup] = useState<{selected: BrowserSelection; serial: number; target: Element} | null>(null);

  useEffect(() => {
    const root = marker.current?.closest<HTMLElement>(scope);
    if (!root || !owner || owner === "guest") return;
    let pending = 0;
    let last: Range | undefined;
    const close = () => { window.clearTimeout(pending); last = undefined; setLookup(null); };
    const down = (e: PointerEvent) => {
      if (box.current && e.composedPath().includes(box.current)) return;
      setSettings(false);
      const surface = (e.target as Element).closest(scope + ", [data-learning-surface=reading]");
      if (!pinned || (surface && surface !== root)) close();
      else last = undefined;
    };
    const schedule = (delay: number) => {
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        const range = document.getSelection();
        if (!range?.rangeCount || range.isCollapsed) return;
        const r = range.getRangeAt(0);
        if (last && r.compareBoundaryPoints(Range.START_TO_START, last) === 0 &&
          r.compareBoundaryPoints(Range.END_TO_END, last) === 0) return;
        const selected = selectedLearningText(root);
        if (!selected) return;
        last = range.getRangeAt(0).cloneRange();
        notify.current?.();
        setLookup({ selected, serial: ++serial.current, target: root.closest("dialog") ?? document.body });
      }, delay);
    };
    const up = (e: PointerEvent) => { if (e.button === 0) schedule(0); };
    const touch = () => { if (window.matchMedia("(pointer: coarse)").matches) schedule(350); };
    const key = (e: KeyboardEvent) => {
      if (!box.current) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.composedPath().includes(box.current) &&
        !(e.target as Element)?.closest?.("input,textarea,[contenteditable]")) e.stopPropagation();
    };
    root.addEventListener("pointerup", up);
    document.addEventListener("selectionchange", touch);
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.clearTimeout(pending);
      root.removeEventListener("pointerup", up);
      document.removeEventListener("selectionchange", touch);
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [owner, pinned]);

  const anchor = lookup?.target;
  useLayoutEffect(() => {
    if (!lookup || !box.current) return;
    const el = box.current;
    if (el.showPopover && !el.matches(":popover-open")) el.showPopover();
    return attachBookPopupLayout(el, lookup.selected.rect);
  // Keep the mounted panel in place when only its pinned content changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);

  return <>
    <span hidden ref={marker} />
    {lookup && createPortal(<section ref={box} data-lookup-popup="" popover="manual" role="dialog" aria-label="划词查询"
      data-translucent={prefs.opacity < 100 || undefined}
      className={styles.popup + " " + styles.learningPopup}
      style={{ "--paper": rgba(prefs.background, prefs.opacity), "--ink": prefs.text, "--accent": prefs.accent } as CSSProperties}>
      <header className={styles.popupHeader}>
        <span className={styles.popupTitle}>Context Reader</span>
        <PopupTransparency value={100 - prefs.opacity} onChange={value => change({opacity: 100 - value})} />
        <button type="button" aria-pressed={pinned} aria-label={pinned ? "取消固定弹窗位置" : "固定弹窗位置"} title={pinned ? "取消固定" : "固定位置"} onClick={() => setPinned(v => !v)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3 21 8 17 9 15 15 9 9 15 7Z M9 9 6 12 12 18 15 15 M9 15 3 21"/></svg>
        </button>
        <button type="button" aria-expanded={settings} onClick={() => setSettings(v => !v)}>外观</button>
        <button type="button" aria-label="关闭解释" onClick={() => { setLookup(null); setSettings(false); }}>×</button>
      </header>
      {settings && <div className={styles.appearance}>
        {(["background","text","accent"] as const).map((key,i) => <label key={key}>{["背景","文字","强调色"][i]}
          <input type="color" value={prefs[key]} onChange={e => change({[key]:e.target.value})}/></label>)}
      </div>}
      <Lookup serial={lookup.serial} selected={lookup.selected} title={title} owner={owner} articleId={null} />
    </section>, lookup.target)}
  </>;
}
