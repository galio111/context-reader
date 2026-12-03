"use client";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type { ReadingPdf } from "@/lib/documentPageReader";
import {
  currentDocumentPage,
  documentPageTargets,
  jumpDocumentPage,
  type DocumentPageTarget,
} from "@/lib/documentPageNavigation";

export type ResearchViewport = {
  root: RefObject<HTMLDivElement | null>;
  iframe: RefObject<HTMLIFrameElement | null>;
  pdf: ReadingPdf | null;
  firstPaint: boolean;
  zoom: number;
  changeZoom: (next: number) => void;
  beforeJump: () => void;
  revision: string;
};
function drawWord(
  canvas: HTMLCanvasElement,
  frame: HTMLIFrameElement,
  key: string,
) {
  const doc = frame.contentDocument;
  const [, index, part] = key.split(":");
  const section =
    doc?.querySelectorAll<HTMLElement>("section.docx")[Number(index)];
  if (!doc || !section) return;
  const box = section.getBoundingClientRect(),
    h =
      parseFloat(doc.defaultView!.getComputedStyle(section).minHeight) ||
      box.height;
  const y = box.top + Number(part) * h,
    scale = canvas.width / box.width;
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  for (const el of section.querySelectorAll<HTMLElement>("p,img")) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= y || r.top >= y + h) continue;
    if (el.tagName === "IMG") {
      const img = el as HTMLImageElement;
      if (img.complete && img.naturalWidth)
        ctx.drawImage(img, r.left - box.left, r.top - y, r.width, r.height);
      continue;
    }
    const range = doc.createRange();
    range.selectNodeContents(el);
    ctx.fillStyle = "#64696e";
    for (const line of range.getClientRects()) {
      if (line.width > 0)
        ctx.fillRect(
          line.left - box.left,
          line.top - y + line.height * 0.32,
          line.width,
          Math.max(1, line.height * 0.3),
        );
    }
  }
}
function PageThumb({
  n,
  target,
  viewport,
  active,
  go,
}: {
  n: number;
  target: DocumentPageTarget;
  viewport: ResearchViewport;
  active: boolean;
  go: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { pdf, firstPaint, iframe } = viewport;
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || (pdf && !firstPaint)) return;
    let cancelled = false,
      task:
        | ReturnType<Awaited<ReturnType<ReadingPdf["getPage"]>>["render"]>
        | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const draw = () =>
          void (async () => {
            if (cancelled) return;
            if (!pdf) {
              if (iframe.current) drawWord(canvas, iframe.current, target.key);
              return;
            }
            const page = await pdf.getPage(n);
            if (cancelled) return;
            const view = page.getViewport({
              scale: canvas.width / page.getViewport({ scale: 1 }).width,
            });
            canvas.height = Math.ceil(view.height);
            task = page.render({ canvas, viewport: view });
            await task.promise;
          })().catch(() => {});
        draw();
      },
      { root: canvas.closest(".wp-pages"), rootMargin: "80px" },
    );
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
      task?.cancel();
    };
  }, [n, pdf, firstPaint, iframe, target.key]);
  return (
    <button
      type="button"
      className="wp-thumb"
      aria-label={`第 ${n} 页`}
      aria-current={active ? "page" : undefined}
      onClick={go}
    >
      <span>{n}</span>
      {pdf?.thumbnailUrl && firstPaint ? (
        // The private thumbnail endpoint requires the same authenticated request as the page.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={pdf.thumbnailUrl(n)}
          loading="lazy"
          fetchPriority="low"
          width="148"
          height="200"
          alt=""
        />
      ) : (
        <canvas ref={ref} width="188" height="254" aria-hidden="true" />
      )}
    </button>
  );
}
export function ResearchPageTools({
  viewport,
  rail,
  footer,
}: {
  viewport: ResearchViewport;
  rail: HTMLElement | null;
  footer: HTMLElement | null;
}) {
  const { root, iframe, pdf, revision, firstPaint, zoom, changeZoom } =
    viewport;
  const [targets, setTargets] = useState<DocumentPageTarget[]>([]),
    [active, setActive] = useState(1);
  const [draft, setDraft] = useState("1");
  const edge = useCallback(() => {
    return (
      (root.current?.closest(".wp-canvas")?.getBoundingClientRect().top ?? 0) +
      16
    );
  }, [root]);
  useLayoutEffect(() => {
    if (!root.current) return;
    const pages = documentPageTargets(root.current, iframe.current);
    setTargets(pages);
    let frame = 0;
    const measure = () => {
      frame = 0;
      setActive(currentDocumentPage(pages, edge()));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [root, iframe, pdf, firstPaint, revision, edge]);
  useEffect(() => {
    setDraft(String(active));
  }, [active]);
  function go(n: number) {
    if (!Number.isInteger(n) || !targets[n - 1]) {
      setDraft(String(active));
      return;
    }
    viewport.beforeJump();
    jumpDocumentPage(targets[n - 1], edge());
    setActive(n);
    setDraft(String(n));
  }
  const pct = Math.round(zoom * 100);
  return (
    <>
      {rail &&
        createPortal(
          targets.map((t, i) => (
            <PageThumb
              key={t.key}
              n={i + 1}
              target={t}
              viewport={viewport}
              active={active === i + 1}
              go={() => go(i + 1)}
            />
          )),
          rail,
        )}
      {footer &&
        createPortal(
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go(Number(draft));
              }}
            >
              <label>
                页码{" "}
                <input
                  aria-label="跳转页码"
                  value={draft}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => {
                    if (Number(draft) !== active) go(Number(draft));
                  }}
                />
              </label>{" "}
              / {targets.length || "…"}
            </form>
            <div className="wp-zoom">
              <button onClick={() => changeZoom(0)}>适宽</button>
              <button aria-label="原始比例 100%" onClick={() => changeZoom(1)}>
                1:1
              </button>
              <input
                aria-label="文档缩放百分比"
                type="number"
                min="25"
                max="400"
                key={pct}
                defaultValue={pct}
                onFocus={(e) => e.target.select()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  const n = e.currentTarget.valueAsNumber;
                  if (Number.isFinite(n))
                    changeZoom(Math.min(4, Math.max(0.25, n / 100)));
                }}
              />
              <span>%</span>
              <button
                aria-label="缩小文档"
                disabled={pct <= 25}
                onClick={() => changeZoom(Math.max(0.25, zoom - 0.1))}
              >
                −
              </button>
              <input
                aria-label="调整缩放"
                type="range"
                min="25"
                max="400"
                value={pct}
                onChange={(e) => changeZoom(Number(e.target.value) / 100)}
              />
              <button
                aria-label="放大文档"
                disabled={pct >= 400}
                onClick={() => changeZoom(Math.min(4, zoom + 0.1))}
              >
                ＋
              </button>
            </div>
          </>,
          footer,
        )}
    </>
  );
}
