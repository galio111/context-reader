"use client";
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type PointerEvent,
} from "react";
type Box = { left: number; top: number; width: number; height: number };
export type LookupPlacement = { bounds: Box; fixed: boolean };
function bounded(b: Box): Box {
  const width = Math.min(innerWidth - 12, Math.max(280, b.width)),
    height = Math.min(innerHeight - 12, Math.max(200, b.height));
  return {
    width,
    height,
    left: Math.max(6, Math.min(innerWidth - width - 6, b.left)),
    top: Math.max(6, Math.min(innerHeight - height - 6, b.top)),
  };
}
export function LookupWindow({
  anchor,
  close,
  children,
  placement,
}: {
  placement: RefObject<LookupPlacement | null>;
  anchor: { x: number; y: number };
  close: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box>(() =>
    bounded(
      placement.current?.bounds ?? {
        left: anchor.x + 12,
        top: anchor.y + 12,
        width: 420,
        height: 460,
      },
    ),
  );
  const [fixed, setFixed] = useState(placement.current?.fixed ?? false);
  useLayoutEffect(() => {
    placement.current = { bounds: box, fixed };
  }, [box, fixed, placement]);
  useLayoutEffect(() => {
    setBox((b) =>
      fixed
        ? bounded(b)
        : bounded({
            ...b,
            left:
              anchor.x + b.width + 18 < innerWidth
                ? anchor.x + 12
                : anchor.x - b.width - 12,
            top:
              anchor.y + b.height + 18 < innerHeight
                ? anchor.y + 12
                : anchor.y - b.height - 12,
          }),
    );
  }, [anchor, fixed]);
  useLayoutEffect(() => {
    const resize = () => setBox((b) => bounded(b));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useLayoutEffect(() => {
    if (fixed) return;
    const dismiss = (e:Event) => {
      if (!panel.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [fixed, close]);
  const gesture = useRef<{
    box: Box;
    x: number;
    y: number;
    id: number;
    size: boolean;
  } | null>(null);
  function start(e: PointerEvent<HTMLElement>, size = false) {
    if (e.button !== 0 || (!size && (e.target as Element).closest("button")))
      return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = {
      box,
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      size,
    };
    setFixed(true);
  }
  function move(e: PointerEvent<HTMLElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y,
      b = g.box;
    setBox(
      bounded(
        g.size
          ? {
              ...b,
              width: Math.min(innerWidth - b.left - 6, b.width + dx),
              height: Math.min(innerHeight - b.top - 6, b.height + dy),
            }
          : { ...b, left: b.left + dx, top: b.top + dy },
      ),
    );
  }
  const handlers = {
    onPointerMove: move,
    onLostPointerCapture: () => {
      gesture.current = null;
    },
  };
  return (
    <section
      ref={panel}
      className="wp-popup rs-inspector rp-lookup"
      style={box}
      role="dialog"
      aria-label="划词翻译"
    >
      <header
        onPointerDown={(e) => start(e)}
        {...handlers}
        title="拖动标题栏移动翻译窗"
      >
        <h2>
          <span aria-hidden="true">⠿ </span>划词翻译
        </h2>
        <button
          className="rp-pin-toggle"
          aria-pressed={fixed}
          onClick={() => setFixed((v) => !v)}
        >
          {fixed ? "已固定" : "跟随划词"}
        </button>
        <button aria-label="关闭浮窗" onClick={close}>
          ×
        </button>
      </header>
      <div className="rp-lookup-content">{children}</div>
      <button
        className="rp-resize"
        aria-label="调整翻译窗大小"
        title="拖动调整大小，也可用方向键"
        onPointerDown={(e) => start(e, true)}
        {...handlers}
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            setBox((b) =>
              bounded({
                ...b,
                width:
                  b.width +
                  (e.key === "ArrowRight"
                    ? 16
                    : e.key === "ArrowLeft"
                      ? -16
                      : 0),
                height:
                  b.height +
                  (e.key === "ArrowDown" ? 16 : e.key === "ArrowUp" ? -16 : 0),
              }),
            );
          }
        }}
      >
        ◢
      </button>
    </section>
  );
}
