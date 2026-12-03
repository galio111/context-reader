"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  documentPenPages,
  DOCUMENT_PEN_COLORS,
  type DocumentPenColor,
} from "@/lib/documentPen";
import type { Entry } from "@/lib/researchLibrary";
import { createPortal } from "react-dom";
import {
  paperFragments,
  freePinPosition,
  type PaperBox,
} from "@/lib/paperTextLayout";
import { ResearchColors } from "./ResearchColors";

export const noteColor = (entry: Entry) =>
  entry.data.color ?? (entry.data.detail ? "blue" : "red");
type Pin = { id: string; x: number; y: number };
export function ResearchPins({
  area,
  entries,
  noteHost,
  active,
  recolor,
  remove,
}: {
  area: RefObject<HTMLDivElement | null>;
  entries: Entry[];
  noteHost: HTMLElement | null;
  active: boolean;
  recolor: (e: Entry, c: DocumentPenColor) => void;
  remove: (e: Entry) => void;
}) {
  const [pins, setPins] = useState<Pin[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [fixed, setFixed] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  function cancelClose() {
    clearTimeout(closeTimer.current);
  }
  function close() {
    cancelClose();
    setFixed(false);
    setOpen(null);
  }
  function preview(id: string) {
    cancelClose();
    if (!fixed) setOpen(id);
  }
  function leave() {
    if (!fixed) {
      cancelClose();
      closeTimer.current = setTimeout(() => setOpen(null), 360);
    }
  }
  useLayoutEffect(() => {
    if (!active) {
      setOpen(null);
      setFixed(false);
    }
    return () => clearTimeout(closeTimer.current);
  }, [active]);
  const selected = entries.find((e) => e.id === open);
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
      const ink = new Map<Element, PaperBox[]>();
      for (const e of entries) {
        const r = e.data.rects?.at(-1),
          page = r && pages.get(r.page);
        if (!r || !page) continue;
        watch(page);
        const box = page.getBoundingClientRect();
        if (!box.height) continue;
        let occupied = ink.get(page);
        if (!occupied) {
          occupied = paperFragments(page);
          ink.set(page, occupied);
        }
        const size = 22 / scale;
        const pos = freePinPosition(
          (r.x + r.width) * box.width + 3 / scale,
          r.y * box.height - size * 0.75,
          box.width,
          box.height,
          size,
          occupied,
        );
        occupied.push({
          ...pos,
          right: pos.left + size,
          bottom: pos.top + size,
        });
        next.push({
          id: e.id,
          x:
            (frameBox?.left ?? 0) + (box.left + pos.left) * scale - origin.left,
          y: (frameBox?.top ?? 0) + (box.top + pos.top) * scale - origin.top,
        });
      }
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
      const changed = records.some((r) => {
        if (overlay.current?.contains(r.target)) return false;
        if (r.type !== "childList") return true;
        return [...r.addedNodes, ...r.removedNodes].some(
          (n) =>
            !(
              n instanceof Element &&
              n.matches("[data-document-highlight],[data-document-pen-layer]")
            ),
        );
      });
      if (changed) schedule();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "data-rendered"],
    });
    function outside(e: PointerEvent) {
      if (
        !overlay.current?.contains(e.target as Node) &&
        !noteHost?.contains(e.target as Node)
      )
        close();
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
  }, [active, area, entries, noteHost]);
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
            style={{ left: p.x, top: p.y }}
            onMouseEnter={() => preview(p.id)}
            onMouseLeave={leave}
            onFocus={() => preview(p.id)}
            onBlur={leave}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
          >
            <button
              className="rp-pin"
              aria-expanded={open === p.id}
              aria-label={"查看批注：" + entry.data.text}
              onClick={() => {
                cancelClose();
                setOpen(p.id);
                setFixed(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  cancelClose();
                  setOpen(p.id);
                  setFixed(true);
                  requestAnimationFrame(() =>
                    noteHost
                      ?.querySelector<HTMLButtonElement>("button")
                      ?.focus(),
                  );
                }
              }}
            >
              <i style={{ background: DOCUMENT_PEN_COLORS[color].stroke }} />
            </button>
          </div>
        );
      })}
      {selected &&
        active &&
        noteHost &&
        createPortal(
          <section
            className="rp-pin-card"
            aria-label="文字批注"
            onMouseEnter={cancelClose}
            onMouseLeave={leave}
            onFocus={() => {
              cancelClose();
              setFixed(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
          >
            <i
              className="rp-note-accent"
              style={{
                background: DOCUMENT_PEN_COLORS[noteColor(selected)].stroke,
              }}
            />
            <p>{selected.data.detail}</p>
            <ResearchColors
              color={noteColor(selected)}
              onChange={(c) => recolor(selected, c)}
            />
            <button
              onClick={() => {
                remove(selected);
                close();
              }}
            >
              删除批注
            </button>
            <button aria-label="关闭批注" onClick={close}>
              ×
            </button>
          </section>,
          noteHost,
        )}
    </div>
  );
}
