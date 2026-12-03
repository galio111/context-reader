"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  documentPenPages,
  DOCUMENT_PEN_COLORS,
  type DocumentPenColor,
} from "@/lib/documentPen";
import type { Entry } from "@/lib/researchLibrary";
import { ResearchColors } from "./ResearchColors";

export const noteColor = (entry: Entry) =>
  entry.data.color ?? (entry.data.detail ? "blue" : "red");
type Pin = { id: string; x: number; y: number };
export function ResearchPins({
  area,
  entries,
  active,
  recolor,
  remove,
}: {
  area: RefObject<HTMLDivElement | null>;
  entries: Entry[];
  active: boolean;
  recolor: (e: Entry, c: DocumentPenColor) => void;
  remove: (e: Entry) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const overlay = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = area.current;
    if (!root || !active || !entries.length) {
      setPins([]);
      return;
    }
    let pending = 0,
      frameDoc: Document | null = null;
    const observed = new Set<Element>();
    function watch(element: Element) {
      if (!observed.has(element)) {
        observed.add(element);
        resize.observe(element);
      }
    }
    function measure() {
      pending = 0;
      const origin = overlay.current?.getBoundingClientRect();
      if (!origin || !root) return;
      const frame = root.querySelector("iframe");
      if (frame?.contentDocument && frame.contentDocument !== frameDoc) {
        frameDoc = frame.contentDocument;
        inner.disconnect();
        inner.observe(frameDoc, { childList: true, subtree: true });
      }
      const grid = documentPenPages(frameDoc?.body ?? root);
      const pages = new Map(grid.map((p) => [p.key, p.element]));
      const frameBox = frame?.getBoundingClientRect();
      const scale =
        frameBox && frame?.clientWidth ? frameBox.width / frame.clientWidth : 1;
      if (frame) watch(frame);
      const next: Pin[] = [];
      for (const e of entries) {
        const r = e.data.rects?.at(-1),
          page = r && pages.get(r.page);
        if (!r || !page) continue;
        watch(page);
        const box = page.getBoundingClientRect();
        if (!box.height) continue;
        next.push({
          id: e.id,
          x:
            (frameBox?.left ?? 0) +
            (box.left +
              Math.min(
                box.width - 22 / scale,
                (r.x + r.width) * box.width + 3 / scale,
              )) *
              scale -
            origin.left,
          y:
            (frameBox?.top ?? 0) +
            (box.top + box.height * r.y) * scale -
            origin.top -
            Math.min(18, Math.max(10, (r.height ?? 0) * box.height * scale)),
        });
      }
      next.sort((a, b) => a.y - b.y);
      for (let i = 1; i < next.length; i++)
        if (Math.abs(next[i].x - next[i - 1].x) < 20)
          next[i].y = Math.max(next[i].y, next[i - 1].y + 18);
      setPins((prev) =>
        prev.length === next.length &&
        prev.every(
          (p, i) =>
            p.id === next[i].id && p.x === next[i].x && p.y === next[i].y,
        )
          ? prev
          : next,
      );
    }
    function schedule() {
      if (!pending) pending = requestAnimationFrame(measure);
    }
    const resize = new ResizeObserver(schedule),
      inner = new MutationObserver(schedule);
    const observer = new MutationObserver((records) => {
      if (records.some((r) => !overlay.current?.contains(r.target))) schedule();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "data-rendered"],
    });
    function outside(e: PointerEvent) {
      if (!overlay.current?.contains(e.target as Node)) setOpen(null);
    }
    document.addEventListener("pointerdown", outside, true);
    root.addEventListener("scroll", schedule, true);
    watch(root);
    root.addEventListener("load", schedule, true);
    schedule();
    return () => {
      cancelAnimationFrame(pending);
      resize.disconnect();
      inner.disconnect();
      observer.disconnect();
      root.removeEventListener("load", schedule, true);
      root.removeEventListener("scroll", schedule, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [active, area, entries]);
  return (
    <div className="rp-pins" ref={overlay}>
      {pins.map((p) => {
        const entry = entries.find((e) => e.id === p.id);
        if (!entry) return null;
        const color = noteColor(entry);
        return (
          <div
            key={p.id}
            className="rp-pin-wrap"
            data-align={
              p.x > (area.current?.clientWidth ?? 0) / 2 ? "end" : "start"
            }
            style={{ left: p.x, top: p.y, zIndex: open === p.id ? 3 : 1 }}
            onMouseEnter={() => setOpen(p.id)}
            onMouseLeave={(e) => {
              if (!e.currentTarget.contains(document.activeElement))
                setOpen(null);
            }}
            onFocus={() => setOpen(p.id)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setOpen(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setOpen(null);
              }
            }}
          >
            <button
              className="rp-pin"
              aria-expanded={open === p.id}
              aria-label={
                "查看" +
                (entry.data.detail ? "批注" : "下划线") +
                "：" +
                entry.data.text
              }
              onClick={() => setOpen(p.id)}
            >
              <i style={{ background: DOCUMENT_PEN_COLORS[color].stroke }} />
            </button>
            {open === p.id && (
              <div className="rp-pin-card">
                <strong>{entry.data.detail ? "文字批注" : "下划线"}</strong>
                <p>{entry.data.detail || entry.data.text}</p>
                <ResearchColors
                  color={color}
                  disabled={false}
                  onChange={(c) => recolor(entry, c)}
                />
                <button onClick={() => remove(entry)}>
                  删除{entry.data.detail ? "批注" : "下划线"}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
