import type { PDFDocumentProxy, PDFWorker } from "pdfjs-dist";
import { cacheDocument, readCachedDocument } from "./documentBinaryCache";
import { pdfOptions } from "./documentClient";
import type { ReadingPdf } from "./documentPageReader";

export function createResearchPageReader(
  library: typeof import("pdfjs-dist"),
  worker: PDFWorker,
  owner: string | null,
  id: string,
  url: string,
  count: number,
  signal: AbortSignal,
  isActive: () => boolean,
  originalLibrary: () => Promise<typeof library> = async () => library,
) {
  type Page = Awaited<ReturnType<PDFDocumentProxy["getPage"]>>;
  const tasks = new Set<ReturnType<typeof library.getDocument>>();
  const pages = new Map<string, Promise<Page>>();
  const available = new Set<number>();
  let fallback: Promise<PDFDocumentProxy> | undefined;
  let prefetch:
    | { n: number; controller: AbortController; result: Promise<ArrayBuffer> }
    | undefined;
  let warming: Promise<void> | undefined;
  const foreground = new Set<string>();
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  async function bytes(
    n: number,
    full: boolean,
    abort: AbortSignal,
    speculative = false,
  ) {
    const key = id + ":reading-v2:" + n + (full ? ":original" : "");
    let data = await readCachedDocument(owner, key, owner ?? undefined);
    abort.throwIfAborted();
    if (!data) {
      const r = await fetch(
        url + "&page=" + n + "&reading=" + (full ? "original" : "compact"),
        {
          signal: AbortSignal.any([abort, AbortSignal.timeout(45000)]),
          cache: "no-store",
          priority: speculative ? "low" : "high",
        },
      );
      if (!r.ok) throw Error("未能读取这一页");
      data = await r.arrayBuffer();
      abort.throwIfAborted();
      void cacheDocument(owner, key, data, owner ?? undefined);
    }
    if (!full && !available.has(n)) {
      available.add(n);
    }
    return data;
  }
  function originalPage(n: number) {
    if (!fallback) {
      fallback = originalLibrary().then((runtime) => {
        signal.throwIfAborted();
        const task = runtime.getDocument({
          url,
          ...pdfOptions,
          rangeChunkSize: 262144,
          disableAutoFetch: true,
          disableStream: true,
        });
        tasks.add(task);
        return task.promise;
      }).catch((err) => {
        fallback = undefined;
        throw err;
      });
    }
    return fallback.then((doc) => doc.getPage(n));
  }
  function load(n: number, full = false): Promise<Page> {
    const key = n + ":" + full;
    const existing = pages.get(key);
    if (existing) return existing;
    foreground.add(key);
    // Yield the bandwidth of a speculative page immediately on a jump.
    if (prefetch && prefetch.n !== n) prefetch.controller.abort();
    const job = (async () => {
      const data = await (!full &&
      prefetch?.n === n &&
      !prefetch.controller.signal.aborted
        ? prefetch.result
        : bytes(n, full, signal));
      signal.throwIfAborted();
      const task = library.getDocument({
        data: data.slice(0),
        worker,
        ...pdfOptions,
      });
      tasks.add(task);
      const doc = await task.promise;
      signal.throwIfAborted();
      return doc.getPage(1);
    })()
      .catch(async (err) => {
        signal.throwIfAborted();
        if (err?.name === "AbortError") {
          pages.delete(key);
          return load(n, full);
        }
        return originalPage(n);
      })
      .finally(() => foreground.delete(key));
    pages.set(key, job);
    job.catch(() => pages.delete(key));
    return job;
  }
  async function warm() {
    // Download compact reading copies, without allocating a canvas for every page.
    for (let n = 1; n <= count && !signal.aborted && isActive(); n++) {
      if (available.has(n)) continue;
      while (foreground.size && !signal.aborted && isActive()) await pause(100);
      if (signal.aborted || !isActive()) break;
      const controller = new AbortController();
      const result = bytes(
        n,
        false,
        AbortSignal.any([signal, controller.signal]),
        true,
      );
      prefetch = { n, controller, result };
      try {
        await result;
      } catch {
        if (controller.signal.aborted) n--;
      } finally {
        prefetch = undefined;
      }
    }
  }
  const reader: ReadingPdf = {
    numPages: count,
    getPage: (n) => load(n),
    getFullPage: (n) => load(n, true),
    thumbnailUrl: (n) => url + "&page=" + n + "&reading=thumbnail",
  };
  return {
    reader,
    warm() {
      return (warming ??= warm().finally(() => {
        warming = undefined;
      }));
    },
    async destroy() {
      prefetch?.controller.abort();
      await Promise.allSettled([...tasks].map((t) => t.destroy()));
    },
  };
}
