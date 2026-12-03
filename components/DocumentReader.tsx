"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { DocumentPageNavigation } from "./DocumentPageNavigation";
import { DocumentPenColors } from "./DocumentPenColors";
import { DocumentViewportControls } from "./DocumentViewportControls";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ImportedArticle } from "@/types/article";
import type { WordContext } from "@/types/reader";
import { cacheDocument, documentCacheOwner, readCachedDocument } from "@/lib/documentBinaryCache";
import { documentUrl } from "@/lib/documentSource";
import { acquirePdfSlot, pdfLibrary, pdfOptions } from "@/lib/documentClient";
import { readDocumentSelection, selectDocumentWord, documentCaretAtPoint, setDocumentDragRange, clearDocumentSelectionHighlight } from "@/lib/documentSelection";
import { observeSandboxedSelection } from "@/lib/documentSelectionObserver";
import { acquirePdfRender } from "@/lib/pdfRenderQueue";
import { createPageReader, type ReadingPdf } from "@/lib/documentPageReader";
import { createResearchPageReader } from "@/lib/researchPageReader";
import { DOCUMENT_RANGE_CHUNK, openDocumentRanges } from "@/lib/documentRangeReader";
import { followPaperSelection } from "@/lib/paperSelectionScroll";
import { paperCaretGesture } from "@/lib/paperTextLayout";
import { cleanDocumentText } from "@/lib/documentUnicode";
import { retainPdfSelectionGeometry } from "@/lib/pdfSelectionGeometry";
import styles from "./DocumentReader.module.css";
import { useDocumentZoomAnchor } from "./useDocumentZoomAnchor";
import { normalizeDocxImageCrops } from "@/lib/docxImageLayout";
import { captureDocumentPenRects,type DocumentPenMark,type DocumentPenRect } from "@/lib/documentPen";
import { useDocumentPen } from "./useDocumentPen";


function PdfPage({ inkFirst, pdf, number, width, zoom, preload, settled, enabled, detailReady, onPaint }: { inkFirst:boolean; pdf: ReadingPdf; enabled: boolean; detailReady: boolean; number: number; width: number; zoom: number; preload: boolean; settled: boolean; onPaint: (number: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const pageSection = useRef<HTMLElement>(null);
  const painted = useRef<{ width: number; key: string; full: boolean; ratio: number } | null>(null);
  const baseSize = useRef({ width: 612, height: 792 });
  const [near, setNear] = useState(number === 1);
  const [visible, setVisible] = useState(number === 1);
  const full = inkFirst ? near : visible && settled;
  const [height, setHeight] = useState(width * 1.414);
  const [pageWidth, setPageWidth] = useState(width);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [detail, setDetail] = useState(false);
  const [originalReady, setOriginalReady] = useState(false);
  useEffect(() => {
    if (!ready || !full || !pdf.getFullPage || (inkFirst ? !visible || !settled || zoom < 1.75 : !detailReady && zoom <= 1)) return;
    const timer = setTimeout(() => setDetail(true), 250);
    return () => clearTimeout(timer);
  }, [ready, full, pdf, detailReady, zoom,inkFirst,visible,settled]);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    const scale = zoom ? zoom * 96 / 72 : width / baseSize.current.width;
    setHeight(baseSize.current.height * scale); setPageWidth(baseSize.current.width * scale);
  }, [width, zoom]);
  useEffect(() => {
    const observer = new IntersectionObserver(entries => setNear(entries.some(e => e.isIntersecting)), { rootMargin: "3000px" });
    // Observe the sized page, never the initially empty zero-height paint host.
    const visibleObserver = new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting)), { rootMargin: "150px" });
    if (pageSection.current) { observer.observe(pageSection.current); visibleObserver.observe(pageSection.current); }
    return () => { observer.disconnect(); visibleObserver.disconnect(); };
  }, []);
  useLayoutEffect(() => {
    const host = ref.current;
    if (host && painted.current) {
      // Keep the complete previous frame and its selection geometry visible
      // immediately while a sharper frame is rendered offscreen.
      host.style.width = `${painted.current.width}px`;
      host.style.transform = `scale(${pageWidth / painted.current.width})`;
    }
  }, [pageWidth]);
  useEffect(() => {
    const host = ref.current;
    if (!host || (!enabled && !visible) || (!near && !preload)) return;
    // After preparation, keep distant frames scaled instead of repainting the
    // entire paper for every zoom click. Sharpen when the page approaches view.
    if (!near && painted.current) return;
    const key = `${width}:${zoom}:${attempt}:${detail}`;
    if (!settled && painted.current) return;
    if (painted.current?.key === key && (!full || painted.current.full)) return;
    setError("");
    let disposed = false;
    let staging: HTMLDivElement | undefined;
    const controller = new AbortController();
    let release: (() => void) | undefined;
    let render: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    let layer: InstanceType<Awaited<ReturnType<typeof pdfLibrary>>["TextLayer"]> | undefined;
    void (async () => {
      if (painted.current && painted.current.key !== key) {
        await new Promise(resolve => setTimeout(resolve, 120));
        if (disposed) return;
      }
      const bounds = host.getBoundingClientRect();
      release = await acquirePdfRender(controller.signal, Math.max(0, bounds.top - innerHeight, -bounds.bottom));
      if (disposed) return;
      const page = await (detail && pdf.getFullPage ? pdf.getFullPage(number) : pdf.getPage(number));
      if (disposed) return;
      const base = page.getViewport({ scale: 1 }); baseSize.current = { width: base.width, height: base.height };
      const viewport = page.getViewport({ scale: zoom ? zoom * 96 / 72 : width / page.getViewport({ scale: 1 }).width });
      setHeight(viewport.height); setPageWidth(viewport.width);
      const ratio = full
        ? Math.min(2, window.devicePixelRatio || 1, Math.sqrt(6_000_000 / (viewport.width * viewport.height)))
        : Math.min(window.devicePixelRatio || 1, Math.sqrt(1_500_000 / (viewport.width * viewport.height)));
      const library = await pdfLibrary();
      if (disposed) return;
      const retainedText = detail && painted.current?.full && painted.current.width === viewport.width
        ? host.querySelector<HTMLElement>(":scope > .textLayer") : null;
      if (full && painted.current?.key === key && painted.current.ratio >= ratio * .95) {
        // The prepared source canvas is already sharp enough. Add selection
        // without decoding and painting the same page a second time on scroll.
        const textContent = await page.getTextContent();
        if (disposed) return;
        const text = document.createElement("div"); text.className = "textLayer";
        text.style.setProperty("--total-scale-factor", String(viewport.scale)); text.style.visibility = "hidden";
        staging = text; host.append(text);
        const cleanContent = { ...textContent, items: textContent.items.map(item => "str" in item ? { ...item, str: cleanDocumentText(item.str) } : item) };
        layer = new library.TextLayer({ textContentSource: cleanContent, container: text, viewport });
        await layer.render();
        retainPdfSelectionGeometry(text, layer, cleanContent, viewport);
        if (!disposed) {
          host.querySelectorAll(".textLayer").forEach(previous => { if (previous !== text) previous.remove(); });
          text.style.visibility = ""; staging = undefined;
          painted.current = { ...painted.current, full: true }; onPaint(number);
        }
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width * ratio); canvas.height = Math.ceil(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`; canvas.style.height = `${viewport.height}px`;
      canvas.setAttribute("aria-hidden", "true");
      const text = document.createElement("div"); text.className = "textLayer";
      text.style.setProperty("--total-scale-factor", String(viewport.scale));
      staging = document.createElement("div");
      staging.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none";
      staging.append(canvas, text);
      host.append(staging);
      // Paint source images, vectors and stored annotation appearances together;
      // the transparent text layer adds selection without replacing source text.
      if (full && !retainedText) {
        render = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0], annotationMode: library.AnnotationMode.ENABLE_STORAGE });
        const ink = render.promise.then(() => {
          if (inkFirst && !disposed && !painted.current) {host.querySelector(":scope > canvas")?.remove(); host.prepend(canvas);}
        });
        const [textContent] = await Promise.all([page.getTextContent(),ink]);
        if (disposed) return;
        const cleanContent = { ...textContent, items: textContent.items.map(item => "str" in item ? { ...item, str: cleanDocumentText(item.str) } : item) };
        text.lang = textContent.lang || "en";
        layer = new library.TextLayer({ textContentSource: cleanContent, container: text, viewport });
        await layer.render();
        retainPdfSelectionGeometry(text, layer, cleanContent, viewport);
      } else {
        // Warm local originals without building thousands of offscreen glyph nodes.
        render = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0], annotationMode: library.AnnotationMode.ENABLE_STORAGE });
        render.onContinue = (resume: () => void) => { requestAnimationFrame(resume); };
        await render.promise;
      }
      if (!disposed) {
        if (retainedText) {
          host.querySelector(":scope > canvas")?.replaceWith(canvas); staging?.remove();
        } else host.replaceChildren(canvas, text);
        host.style.width = `${viewport.width}px`;
        host.style.height = `${viewport.height}px`;
        host.style.transform = "none";
        painted.current = { width: viewport.width, key, full, ratio };
        setReady(true); setOriginalReady(detail || !pdf.getFullPage); onPaint(number);
      }
    })().catch(() => {
      staging?.remove();
      // A failed detail upgrade must not replace a usable page with an alert.
      if (!disposed && !painted.current) setError("此页未能完整显示。");
    }).finally(() => release?.());
    return () => { disposed = true; controller.abort(); render?.cancel(); layer?.cancel(); staging?.remove(); };
  }, [inkFirst, pdf, number, width, zoom, near, full, settled, preload, enabled, visible, detail, onPaint, attempt]);
  return <section ref={pageSection} className={styles.page} data-reader-block={`doc-p${number}-b0`} aria-label={`第 ${number} 页`} style={{ width: pageWidth, height }}>
    <div ref={ref} data-document-page={number} data-original-width={baseSize.current.width * 96 / 72} data-rendered={ready} data-original={originalReady} style={{ transformOrigin: "top left" }} />
    {!ready && !error && <span className={styles.pageStatus}>{inkFirst && visible ? "正在载入" : ""}第 {number} 页</span>}
    {error && <p className={styles.pageStatus} role="alert">{error} <button type="button" onClick={() => setAttempt(v => v + 1)}>重新显示</button></p>}
  </section>;
}

const WORD_SHELL = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline';"><style>body{margin:0;background:#eee}*{box-sizing:border-box}::selection{background:#bddcff} .docx-wrapper{padding:0!important;background:#eee!important}section.docx{margin-bottom:16px!important;box-shadow:none!important}</style></head><body></body></html>`;

export interface ResearchReadingTools {
  active?:boolean; owner?:string; openingText?:string;
  shortcut:"Control"|"Alt"|"Shift"|"Meta"; marks:DocumentPenMark[]; renderViewport:(view:import("./research/ResearchPageTools").ResearchViewport)=>React.ReactNode;
  onSelect:(context:WordContext,modifier:boolean,rects:()=>DocumentPenRect[])=>void;
}
export function DocumentReader({ article, onLookup, research }: { article: ImportedArticle; onLookup: (context: WordContext) => void; research?:ResearchReadingTools }) {
  const source = article.document!;
  const fileUrl = research ? "/api/research/files/"+source.id+"?format="+source.format : documentUrl(source);
  const cacheId = research ? "research:"+source.id : source.id;
  const articleRef=useRef(article); articleRef.current=article;
  const modifier=useRef(false);
  const researchRef=useRef(research); researchRef.current=research;
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const wordMouseSurface = useRef<HTMLDivElement>(null);
  const callback = useRef(onLookup);
  const stopEdgeScroll=useRef<(() => void) | undefined>(undefined);
  const drag = useRef<{ resolve?: ReturnType<typeof paperCaretGesture>; anchor: Range; x: number; y: number; moved: boolean } | null>(null);
  const extendPdfDrag = useCallback((x:number,y:number) => {
    const current=drag.current, host=scroller.current;
    if (!current || !host || (!current.moved && Math.hypot(x-current.x,y-current.y)<3)) return;
    const focus=current.resolve ? current.resolve(x,y) : documentCaretAtPoint(host,x,y);
    if (focus) {
      current.moved=true;
      setDocumentDragRange(current.anchor,focus);
    }
  }, []);
  const startPdfDrag = useCallback((event:MouseEvent) => {
    const host=scroller.current, tools=researchRef.current;
    if (!host || event.button!==0 || source.format!=="pdf") return;
    if (!tools && !(event.target as Element).closest(".textLayer")) return;
    modifier.current=event.getModifierState(tools?.shortcut ?? "Control");
    const resolve=tools ? paperCaretGesture(host) : undefined;
    const {clientX:x,clientY:y}=event;
    const anchor=resolve ? resolve(x,y) : documentCaretAtPoint(host,x,y);
    drag.current=anchor ? {resolve,anchor,x,y,moved:false} : null;
    event.preventDefault();
    host.ownerDocument.getSelection()?.removeAllRanges();
    clearDocumentSelectionHighlight(host);
    stopEdgeScroll.current?.();
    const canvas=tools && host.closest<HTMLElement>(".wp-canvas");
    if (anchor && canvas) stopEdgeScroll.current=followPaperSelection(canvas,extendPdfDrag);
  }, [extendPdfDrag,source.format]);
  useEffect(() => {
    const moveOutside = (event:MouseEvent) => {
      if (drag.current?.resolve && event.buttons===1 && !scroller.current?.contains(event.target as Node)) {
        extendPdfDrag(event.clientX,event.clientY);
      }
    };
    window.addEventListener("mousemove",moveOutside);
    const canvas=scroller.current?.closest<HTMLElement>(".wp-canvas");
    const startOnCanvas=(event:MouseEvent) => { if (event.target===canvas) startPdfDrag(event); };
    canvas?.addEventListener("mousedown",startOnCanvas);
    const releaseOutside = (event: MouseEvent) => {
      const container = scroller.current;
      if (!drag.current || !container || container.contains(event.target as Node)) return;
      const moved = drag.current.moved;
      drag.current = null;
      if (moved) {
        const context = readDocumentSelection(container, article);
        if (context) callback.current(context);
      }
    };
    const cancel = () => { drag.current = null; };
    window.addEventListener("mouseup", releaseOutside);
    window.addEventListener("blur", cancel);
    return () => { stopEdgeScroll.current?.();canvas?.removeEventListener("mousedown",startOnCanvas); window.removeEventListener("mousemove",moveOutside);window.removeEventListener("mouseup", releaseOutside); window.removeEventListener("blur", cancel); };
  }, [article,extendPdfDrag,startPdfDrag]);
  const [scrollBusy, setScrollBusy] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => { setScrollBusy(true); clearTimeout(timer); timer = setTimeout(() => setScrollBusy(false), 180); };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("scroll", onScroll, true); };
  }, []);
  const warmOriginal = useRef<(() => Promise<void>) | null>(null);
  const [firstPaint, setFirstPaint] = useState(false);

  const [preparedPages, setPreparedPages] = useState<Set<number>>(() => new Set());
  const markPaint = useCallback((number: number) => {
    setFirstPaint(true);
    setPreparedPages(previous => previous.has(number) ? previous : new Set([...previous, number]));
  }, []);
  useEffect(() => {
    if (firstPaint) void warmOriginal.current?.().catch(() => undefined);
  }, [firstPaint,research?.active]);
  const [pdf, setPdf] = useState<ReadingPdf | null>(null);
  const [wordBytes, setWordBytes] = useState<ArrayBuffer | null>(null);
  const [width, setWidth] = useState(700);
  const [zoom, setZoom] = useState(()=>research && typeof window !== "undefined" && window.innerWidth>=800 ? 1 : 0);
  const captureZoomAnchor = useDocumentZoomAnchor(root,scroller,source.id);
  function changeZoom(next: number | ((value:number)=>number)) { captureZoomAnchor(); setZoom(next); }
  const wordSize=useRef<{width:number;height:number}|null>(null);
  const researchActive=!!research;
  const researchOwner=research?.owner;
  const fittedZoom=useCallback(()=>{
    const originalWidth=wordSize.current?.width || Number(scroller.current?.querySelector<HTMLElement>("[data-original-width]")?.dataset.originalWidth) || 816;
    return width/originalWidth;
  },[width]);
  useEffect(()=>{
    const host=scroller.current;if(!researchActive||!host)return;
    const wheel=(event:WheelEvent)=>{
      if(!event.ctrlKey&&!event.metaKey)return;
      event.preventDefault();captureZoomAnchor();
      const factor=Math.exp(-Math.max(-160,Math.min(160,event.deltaY))*.002);
      setZoom(old=>Math.max(.25,Math.min(4,(old||fittedZoom())*factor)));
    };
    host.addEventListener("wheel",wheel,{passive:false});
    return()=>host.removeEventListener("wheel",wheel);
  },[researchActive,fittedZoom,captureZoomAnchor]);
  const scaleWord=useCallback(()=>{
    const frame=iframe.current, size=wordSize.current;
    if(!frame||!frame.parentElement||!size)return;
    const scale=zoom||width/size.width;
    frame.style.width=size.width+"px";frame.style.height=size.height+"px";
    frame.style.transform="scale("+scale+")";
    frame.parentElement.style.width=size.width*scale+"px";frame.parentElement.style.height=size.height*scale+"px";
  },[zoom,width]);
  const scaleRef=useRef(scaleWord);scaleRef.current=scaleWord;
  useLayoutEffect(scaleWord,[scaleWord]);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [frameReady, setFrameReady] = useState(false);
  const pen = useDocumentPen(source.id, scroller, iframe, source.format === "pdf", `${source.id}:${width}:${zoom}:${frameReady}:${Boolean(wordBytes)}`,research?.marks);
  callback.current = context => {
    if(!research){if(!pen.capture())onLookup(context);return;}
    const host=source.format==="pdf"?scroller.current:iframe.current?.contentDocument?.body;
    research.onSelect(context,modifier.current,()=>host?captureDocumentPenRects(host):[]);
  };
  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(280, entries[0].contentRect.width)));
    observer.observe(host); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const slot = source.format === "pdf" ? acquirePdfSlot() : null;
    let task: ReturnType<Awaited<ReturnType<typeof pdfLibrary>>["getDocument"]> | undefined;
    let pages: ReturnType<typeof createPageReader> | undefined;
    let worker: InstanceType<Awaited<ReturnType<typeof pdfLibrary>>["PDFWorker"]> | undefined;
    setLoading(true); setError(""); setPdf(null); setWordBytes(null); setFirstPaint(false); setPreparedPages(new Set()); warmOriginal.current = null;
    void (async () => {
      const owner = researchOwner ?? documentCacheOwner();
      const libraryPromise = slot ? pdfLibrary(slot.scope).then(async library => {
        if (!controller.signal.aborted) { worker = new library.PDFWorker(); await worker.promise; }
        return library;
      }) : null;
      void libraryPromise?.catch(() => undefined);
      let bytes = await readCachedDocument(owner, cacheId,researchOwner);
      if (controller.signal.aborted) return;
      if (!bytes && source.format === "pdf") {
        const library = await libraryPromise!;
        if (controller.signal.aborted) return;
        if (researchActive) {
          const independent=createResearchPageReader(library,worker!,owner,cacheId,fileUrl,source.pageCount,controller.signal,()=>researchRef.current?.active!==false, () => pdfLibrary(slot!.scope + "-original"));
          pages=independent;
          warmOriginal.current=independent.warm;
          setPdf(independent.reader);setLoading(false);return;
        }
        // Fetch only the first source page before displaying the reader. Other
        // pages enter the existing visible-first render queue after first paint.
        pages = createPageReader(library, worker!, owner, cacheId, fileUrl, source.pageCount, controller.signal);
        try {
          await pages.reader.getPage(1);
          if (controller.signal.aborted) return;
          setPdf(pages.reader); setLoading(false); return;
        } catch {
          await pages.destroy(); pages = undefined;
          if (controller.signal.aborted) return;
        }
        const ranges = await openDocumentRanges(owner, cacheId, fileUrl, controller.signal);
        if (controller.signal.aborted) return;
        warmOriginal.current = () => ranges.warm();
        const transport = new class extends library.PDFDataRangeTransport {
          requestDataRange(begin: number, end: number) {
            void ranges.read(begin, end).then(chunk => {
              if (!controller.signal.aborted) this.onDataRange(begin, chunk);
            }).catch(error => {
              if (!controller.signal.aborted) {
                setError(error instanceof Error ? error.message : "文档暂时无法读取。");
                setLoading(false); void task?.destroy();
              }
            });
          }
          abort() { controller.abort(); }
        }(ranges.length, ranges.initialData, true);
        task = library.getDocument({ range: transport, worker, ...pdfOptions,
          rangeChunkSize: DOCUMENT_RANGE_CHUNK, disableAutoFetch: true, disableStream: true });
        const loaded = await task.promise;
        if (controller.signal.aborted) return;
        setPdf(loaded); setLoading(false);
        return;
      }
      if (!bytes) {
      let response: Response | undefined;
      for (let retry = 0; retry < 3; retry++) {
        try {
          response = await fetch(fileUrl, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]), cache: "no-store" });
          if (response.ok || response.status < 500) break;
        } catch (failure) { if (controller.signal.aborted || retry === 2) throw failure; }
        await new Promise(resolve => setTimeout(resolve, 500 * (retry + 1)));
      }
      if (!response) throw new Error("原 PDF 暂时无法读取，请联网后重试。");
      if (!response.ok) throw new Error("文档暂时无法读取，请确认已联网并登录原账号。");
      bytes = await response.arrayBuffer();
      if (controller.signal.aborted) return;
      void cacheDocument(owner, cacheId, bytes,researchOwner);
      }
      if (source.format === "pdf") {
        const library = await libraryPromise!;
        if (controller.signal.aborted) return;
        task = library.getDocument({ data: bytes, worker, ...pdfOptions });
        const loaded = await task.promise;
        if (!controller.signal.aborted) setPdf(loaded);
      } else setWordBytes(bytes);
      setLoading(false);
    })().catch(e => { if (!controller.signal.aborted) { setError(e instanceof Error ? e.message : "文档打开失败。"); setLoading(false); } });
    return () => {
      controller.abort();
      void Promise.resolve(pages ? pages.destroy() : task?.destroy())
        .finally(() => { worker?.destroy(); slot?.release(); }).catch(() => undefined);
    };
  }, [source.id, source.format, attempt, fileUrl, cacheId, source.pageCount, researchActive,researchOwner]);
  useEffect(() => {
    if (!wordBytes || !frameReady || !iframe.current?.contentDocument) return;
    const frame = iframe.current, doc = frame.contentDocument!;
    let disposed = false;
    let anchor: Range | null = null;
    let resolveWordCaret: ReturnType<typeof paperCaretGesture> | undefined;
    let eventsUntil = 0;
    let stopObserving: (() => void) | undefined;
    let moved = false;
    let startX = 0, startY = 0;
    const down = (event: MouseEvent) => {
      eventsUntil = Date.now() + 500;
      if (event.button !== 0) return;
      modifier.current = event.getModifierState(researchRef.current?.shortcut??"Control");
      resolveWordCaret=researchRef.current ? paperCaretGesture(doc.body) : undefined;
      anchor = resolveWordCaret ? resolveWordCaret(event.clientX,event.clientY) : documentCaretAtPoint(doc.body,event.clientX,event.clientY);
      moved = false; startX = event.clientX; startY = event.clientY;
      if (!anchor) return;
      const canvas=frame.closest<HTMLElement>(".wp-canvas");
      if(canvas && resolveWordCaret){
        stopEdgeScroll.current?.();
        stopEdgeScroll.current=followPaperSelection(canvas,(x,y)=>{
          const b=frame.getBoundingClientRect();
          const focus=resolveWordCaret?.((x-b.left)*frame.clientWidth/b.width,(y-b.top)*frame.clientHeight/b.height);
          if(anchor && focus){moved=true;setDocumentDragRange(anchor,focus);}
        });
      }
      // Starting inside an existing selection must select again, not start the
      // browser's native text drag-and-drop operation inside the iframe.
      event.preventDefault();
      doc.getSelection()?.removeAllRanges();
    };
    const move = (event: MouseEvent) => {
      if (!anchor || event.buttons !== 1) return;
      if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) < 3) return;
      const focus = resolveWordCaret ? resolveWordCaret(event.clientX,event.clientY) : documentCaretAtPoint(doc.body,event.clientX,event.clientY);
      if (focus) { moved = true; setDocumentDragRange(anchor, focus); }
    };
    const submit = () => {
      const context = readDocumentSelection(doc.body, articleRef.current);
      if (context) callback.current(context);
    };
    const up = () => {
      const selected = moved;
      if (anchor) eventsUntil = Date.now() + 500;
      anchor = null; resolveWordCaret=undefined; moved = false;
      if (selected) submit();
    };
    const keyup = (event: KeyboardEvent) => {
      modifier.current=event.getModifierState(researchRef.current?.shortcut??"Control");
      eventsUntil = Date.now() + 500;
      if (event.shiftKey && event.key.startsWith("Arrow")) submit();
    };
    const touchend = () => requestAnimationFrame(() => { if (!disposed) { eventsUntil = Date.now() + 500; submit(); } });
    const doubleClick = (event: MouseEvent) => {
      eventsUntil = Date.now() + 500;
      const context = selectDocumentWord(event, doc.body, articleRef.current);
      if (context) callback.current(context);
    };
    // Mouse events in a script-disabled iframe are suppressed by WebKit. The
    // transparent parent surface owns mouse selection; source pixels stay in
    // the sandbox and native touch/keyboard ranges use the observer below.
    const surface = wordMouseSurface.current;
    const frameEvent = (event: MouseEvent) => {
      const bounds = frame.getBoundingClientRect();
      return new MouseEvent(event.type, { button: event.button, buttons: event.buttons, ctrlKey:event.ctrlKey,altKey:event.altKey,shiftKey:event.shiftKey,metaKey:event.metaKey,
        clientX: (event.clientX - bounds.left) * frame.clientWidth / bounds.width,
        clientY: (event.clientY - bounds.top) * frame.clientHeight / bounds.height });
    };
    const surfaceDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      event.preventDefault(); frame.contentWindow?.focus(); down(frameEvent(event));
    };
    const surfaceMove = (event: MouseEvent) => { if (anchor) move(frameEvent(event)); };
    const surfaceDoubleClick = (event: MouseEvent) => { event.preventDefault(); doubleClick(frameEvent(event)); };
    void import("docx-preview").then(async ({ parseAsync, renderDocument }) => {
      const options = { inWrapper: true, ignoreWidth: false, ignoreHeight: false,
        breakPages: true, renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true,
        renderAltChunks: false, useBase64URL: true, ignoreLastRenderedPageBreak: true };
      const parsed = await parseAsync(wordBytes, options);
      if (disposed) return;
      doc.body.dataset.docxCropLayout = String(normalizeDocxImageCrops(parsed));
      await renderDocument(parsed, doc.body, undefined, options);
      if (disposed) return;
      doc.querySelectorAll("a").forEach(a => a.removeAttribute("href"));
      const contentWidth = doc.body.scrollWidth;
      frame.style.width = `${contentWidth}px`;
      wordSize.current={width:contentWidth,height:doc.body.scrollHeight};
      scaleRef.current();
      setFirstPaint(true);
      doc.addEventListener("mousedown", down);
      doc.addEventListener("mousemove", move);
      doc.addEventListener("mouseup", up);
      doc.addEventListener("dblclick", doubleClick);
      doc.addEventListener("keyup", keyup);
      doc.addEventListener("touchend", touchend);
      frame.ownerDocument.addEventListener("mouseup", up);
      surface?.addEventListener("mousedown", surfaceDown);
      surface?.addEventListener("dblclick", surfaceDoubleClick);
      frame.ownerDocument.addEventListener("mousemove", surfaceMove);
      stopObserving = observeSandboxedSelection(frame, () => Boolean(anchor) || Date.now() < eventsUntil, submit);
    }).catch(() => { if (!disposed) setError("Word 排版未能读取，请将文档另存为 PDF 后导入。"); });
    return () => {
      disposed = true;
      stopObserving?.();
      doc.removeEventListener("mousedown", down); doc.removeEventListener("mousemove", move);
      doc.removeEventListener("mouseup", up); doc.removeEventListener("dblclick", doubleClick);
      doc.removeEventListener("keyup", keyup); doc.removeEventListener("touchend", touchend);
      frame.ownerDocument.removeEventListener("mouseup", up);
      surface?.removeEventListener("mousedown", surfaceDown);
      surface?.removeEventListener("dblclick", surfaceDoubleClick);
      frame.ownerDocument.removeEventListener("mousemove", surfaceMove);
    };
  }, [wordBytes, frameReady]);
  return <div ref={root} className={styles.root} data-native-selection="blue" onPointerDown={e => e.stopPropagation()} onPointerMove={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
    {research ? research.renderViewport({root,iframe,pdf,firstPaint,zoom:zoom||fittedZoom(),changeZoom,beforeJump:()=>captureZoomAnchor.cancel(),revision:`${width}:${zoom}:${frameReady}`}) : <DocumentViewportControls root={root} scroller={scroller}>
      <span>{source.format.toUpperCase()} · {source.format === "pdf" ? `${source.pageCount} 页` : "原文排版"}</span>
      <DocumentPageNavigation root={root} iframe={iframe} documentId={source.id} word={source.format!=="pdf"} revision={`${width}:${zoom}:${frameReady}:${Boolean(wordBytes)}:${firstPaint}`} onJump={()=>captureZoomAnchor.cancel()} afterJump={()=>captureZoomAnchor()}/>
      <div><button type="button" onClick={() => changeZoom(v => Math.max(.25, (v || 1) - .25))} disabled={zoom === .25} aria-label="缩小文档">−</button><span>{zoom ? `${Math.round(zoom * 100)}%` : "适合宽度"}</span><button type="button" onClick={() => changeZoom(v => Math.min(4, (v || 1) + .25))} disabled={zoom === 4} aria-label="放大文档">＋</button><button className={styles.scaleChoice} type="button" aria-label="原始比例 100%" onClick={() => changeZoom(1)}>100%</button><button className={styles.scaleChoice} type="button" onClick={() => changeZoom(0)}>适宽</button></div>
      <div><><button className={styles.penButton} type="button" aria-label="画笔：选句划线" aria-pressed={pen.enabled} disabled={!pen.ready} onClick={pen.toggle} title={pen.enabled ? "关闭画笔，恢复划词翻译" : "开启画笔，选句划线"}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m15 4 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-3-3L6 16l-2 4Z"/><path d="M4 22h16"/></svg><span>画笔</span></button><DocumentPenColors color={pen.color} disabled={!pen.ready} onChange={pen.selectColor}/><button type="button" className={styles.scaleChoice} disabled={!pen.count || !pen.ready} onClick={pen.undo} aria-label="撤销上一处划线">撤销划线</button></><a href={fileUrl} download={source.name}>下载原件</a></div>
    </DocumentViewportControls>}
    {pen.enabled && <p className={styles.penHint} role="status">画笔已开启：拖选句子添加下划线</p>}
    {pen.notice && <p role="alert">{pen.notice}</p>}
    {research && !error && !firstPaint && !pdf && <div className="rp-opening" role="status">
      <small>正在打开{source.format.toUpperCase()}…</small>
      <strong>{article.title}</strong>
      {source.format==="docx" && <p>{research.openingText || article.blocks?.[0]?.text}</p>}
    </div>}
    {!research && loading && <p role="status">正在打开文档…</p>}
    {error && <p role="alert">原件暂时未能打开，页面、图片和标注仍保存在原文件中。<button className={styles.retry} type="button" onClick={() => setAttempt(v => v + 1)}>重新打开原件</button></p>}
    <div ref={scroller} className={styles.scroll} data-document-selection-root onMouseDown={event => startPdfDrag(event.nativeEvent)} onMouseMove={event => {
      if(event.buttons===1) extendPdfDrag(event.clientX,event.clientY);
    }} onMouseUp={event => {
      const current = drag.current; drag.current = null;
      if (current && !current.moved) return;
      if (event.detail > 1) return;
      if ((event.target as HTMLElement).closest("button,a")) return;
      const context = readDocumentSelection(event.currentTarget, article);
      if (context) callback.current(context);
    }} onDoubleClick={event => {
      event.stopPropagation();
      const context = selectDocumentWord(event.nativeEvent, event.currentTarget, article);
      if (context) callback.current(context);
    }} onKeyUp={event => {
      modifier.current=event.getModifierState(researchRef.current?.shortcut??"Control");
      if (event.shiftKey && event.key.startsWith("Arrow")) {
        const context = readDocumentSelection(event.currentTarget, article);
        if (context) callback.current(context);
      }
    }}>
      {pdf && Array.from({ length: pdf.numPages }, (_, i) => <PdfPage key={i} inkFirst={researchActive} pdf={pdf} number={i + 1} width={width} zoom={zoom} enabled={i === 0 || firstPaint || researchActive} detailReady={preparedPages.size === pdf.numPages} preload={!researchActive && firstPaint && pdf.numPages <= 24} settled={!scrollBusy} onPaint={markPaint} />)}
      {source.format === "docx" && <div data-document-word-viewport style={{ position: "relative", width: zoom ? 816 * zoom : width }}><iframe ref={iframe} title={source.name} sandbox="allow-same-origin" srcDoc={WORD_SHELL} onLoad={() => setFrameReady(true)} style={{ border: 0, transformOrigin: "top left", display: "block", width: 816, minHeight: 400 } as CSSProperties} /><div ref={wordMouseSurface} className={styles.wordMouseSurface} aria-hidden="true" /></div>}
    </div>
  </div>;
}
