"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { createRecoverableReader } from "@/components/RecoverableReader";
const CetReader = createRecoverableReader<ComponentProps<typeof import("@/components/cet/CetReader").CetReader>>(
  () => import("@/components/cet/CetReader").then(module => ({ default: module.CetReader })), "cet",
);
import type { CetEntry } from "@/components/cet/CetLibrary";
import { useContext } from "react";
import { UiPreviewOpeningContext } from "./UiPreviewOpeningContext";
import { useRouter } from "next/navigation";
import { HomeRedesign } from "@/components/HomeRedesign";
import dynamic from "next/dynamic";
const BookReader = dynamic(() => import("@/components/books/BookReader"));
const ArticleInput = dynamic(() => import("@/components/ArticleInput").then(module => module.ArticleInput));
const ReaderView = createRecoverableReader<ComponentProps<typeof import("@/components/ReaderView").ReaderView>>(
  () => import("@/components/ReaderView").then(module => ({ default: module.ReaderView })), "article",
);
import { fetchJson } from "@/lib/apiClient";
import { coverSource, type CoverSource } from "@/lib/coverSources";
import { preparePublicBilling } from "@/lib/billingClient";
import { warmCovers } from "@/lib/coverMediaQueue";
import { orderHomepageRecommendations } from "@/lib/homepageRecommendations";
import { emptyRecommendationPreferences } from "@/lib/recommendationPreferencesShared";
import { shanghaiDay } from "@/lib/discoveryPolicy";
import { ACCOUNT_DATA_MERGED_EVENT, accountDataEventKinds } from "@/lib/accountEvents";
import {
  deleteSavedArticle,
  findSavedArticle,
  getSavedArticles,
  saveArticle,
  renameSavedArticle,
  replaceSavedArticleImportedArticle,
  resetArticleReadingProgress,
  saveArticleReadingProgress,
  touchSavedArticle,
} from "@/lib/articles";
import {
  createSourceSentenceIndex,
  findBestSourceSentenceMatchInIndex,
  normalizeForSourceMatch,
  type SourceSentenceIndex,
} from "@/lib/sourceMatching";
import { hasClickableWords, tokenizeArticle } from "@/lib/tokenizer";
import { primeLeadingArticleImage } from "@/lib/articleImagePreload";
import { waitForFastImageLocalization } from "@/lib/articleImageLocalizationPolicy";
import {
  READING_PROGRESS_STABLE_DWELL_MS,
  shouldRestartSavedArticleOnExit,
  usesSavedArticleRestartPolicy,
} from "@/lib/readingProgressPolicy";
import { hasExternalImportedArticleImages, isExternalArticleImageUrl } from "@/lib/articleImageUrls";
import type { ImportedArticle, ImportedImageLayoutWord, SavedArticle } from "@/types/article";
import type { PublicArticle, PublicArticleTranslation, PublicExplanation } from "@/types/publicArticle";
import type { ReaderViewportAnchor, ReaderViewportReport } from "@/types/reader";
import type { VocabularyEntry, VocabularySourceArticle } from "@/types/vocabulary";
import { updateVocabularyEntry } from "@/lib/vocabulary";
import { useAccount } from "@/components/AccountProvider";
import {
  clearTemporaryReading,
  readTemporaryReading,
  updateTemporaryReadingProgress,
  writeTemporaryReading,
  type TemporaryReading,
} from "@/lib/temporaryReading";
import type { HomepageCuration } from "@/lib/homepageCurationShared";
import { STUDY_SOURCE_EVENT, STUDY_SOURCE_RESULT_EVENT } from "@/lib/studyNavigation";
import { initializeLearningStorage, flushLearningStorage, getLearningStorage } from "@/lib/learningStorage";
import { isRefreshNavigation, readRefreshState, writeRefreshState } from "@/lib/refreshContinuity";

interface HomeClientProps {
  initialPublicArticles: PublicArticle[];
  initialCatalogueComplete?: boolean;
  initialCatalogueCounts?: Record<string, number>;
  initialHomepageCuration?: HomepageCuration;
  homeVariant?: "immersive" | "book";
  forceGuestPreview?: boolean;
  forceMemberPreview?: boolean;
}

type PublicArticleDetails = Pick<
  PublicArticle,
  "id" | "title" | "body" | "importedArticle" | "explanations" | "articleTranslations"
>;

type ReaderOriginKind = "pasted-text" | "url-import" | "saved-article" | "temporary-article" | "public-article" | "demo" | "vocabulary";

interface ReaderOriginSnapshot {
  kind: ReaderOriginKind;
  scrollY: number;
  capturedAt: number;
  publicArticleId?: string;
  cardTop?: number;
}

interface ReadingProgressSession {
  startedAt: number;
  baselineAnchor: ReaderViewportAnchor | null;
  lastAnchor: ReaderViewportAnchor | null;
  cumulativeTravel: number;
  rapidScanPending: boolean;
  lastReport: ReaderViewportReport | null;
}

type ReadingProgressMode = "saved-entry" | "vocabulary-source" | "other";

interface ImageLocalizationResult {
  article: ImportedArticle;
  localized: number;
  removed: number;
}

interface PreparedImportedArticle {
  article: ImportedArticle;
  completed?: ImageLocalizationResult;
  background?: {
    requestId: number;
    sourceArticle: ImportedArticle;
    pending: Promise<ImageLocalizationResult>;
  };
}

const PROGRESS_INITIAL_SETTLE_MS = 3_000;
const PROGRESS_MIN_SESSION_MS = 20_000;
const PROGRESS_MIN_TRAVEL_VIEWPORT_RATIO = 0.65;
const PROGRESS_MIN_FORWARD_VIEWPORT_RATIO = 0.35;

interface ReaderSessionSnapshot {
  article: string;
  importedArticle: ImportedArticle | null;
  preloadedExplanations: PublicExplanation[];
  preloadedArticleTranslations: PublicArticleTranslation[];
  articleSource?: VocabularySourceArticle;
  sourceSentenceToHighlight: string;
  sourceWordToHighlight: string;
  sourceJumpRequestId: number;
  viewportAnchor: ReaderViewportAnchor | null;
  savedArticleId: string | null;
  temporaryUserId: string | null;
  progressMode: ReadingProgressMode;
}

const MAX_READER_SESSION_DEPTH = 5;
const READER_HISTORY_STATE_KEY = "contextReaderReaderDepth";
const MAX_SOURCE_MATCH_CACHE_ENTRIES = 24;

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new Error("图片读取失败，请换一张图片重试。"));
    };
    reader.onerror = () => reject(new Error("图片读取失败，请换一张图片重试。"));
    reader.readAsDataURL(file);
  });
}

function textFromLayoutWords(words: ImportedImageLayoutWord[]): string {
  const lines: string[] = [];
  for (const word of words) {
    const line = word.lineText?.trim() || word.text.trim();
    if (line && lines[lines.length - 1] !== line) {
      lines.push(line);
    }
  }
  return lines.join("\n").trim();
}

async function requestImageText(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);

  const { response, data } = await fetchJson<{ text?: string; error?: string }>("/api/ocr-image", {
    method: "POST",
    body: formData,
  }, "OCR 识别失败，请稍后重试。", {
    operation: "image_ocr",
    metadata: { fileType: file.type, fileBytes: file.size },
  });

  if (!response.ok || !data?.text?.trim()) {
    throw new Error(data?.error || "OCR 识别失败，请稍后重试。");
  }
  return data.text.trim();
}

async function requestImageLayoutWords(file: File): Promise<ImportedImageLayoutWord[]> {
  const formData = new FormData();
  formData.append("image", file);

  const { response, data } = await fetchJson<{ words?: ImportedImageLayoutWord[]; error?: string }>("/api/ocr-image-layout", {
    method: "POST",
    body: formData,
  }, "图片词框识别失败，请稍后重试。", {
    operation: "image_layout_ocr",
    metadata: { fileType: file.type, fileBytes: file.size },
  });

  if (!response.ok || !Array.isArray(data?.words) || data.words.length === 0) {
    throw new Error(data?.error || "图片词框识别失败。");
  }
  return data.words;
}

export function HomeClient({ initialPublicArticles: bootstrapArticles, initialCatalogueComplete = true, initialCatalogueCounts, initialHomepageCuration, homeVariant = "immersive", forceGuestPreview = false, forceMemberPreview = false }: HomeClientProps) {
  const skipOpening = useContext(UiPreviewOpeningContext);
  const { account, isOffline, localAccount, loading: accountLoading, requireAccount } = useAccount();
  const continuityOwner = account.profile?.userId ?? (isOffline ? localAccount?.userId : undefined) ?? "guest";
  const [homepageCuration, setHomepageCuration] = useState(initialHomepageCuration);
  const [initialPublicArticles, setPublicArticles] = useState(bootstrapArticles);
  const spaceRouter = useRouter();
  const [catalogueStatus, setCatalogueStatus] = useState<"idle" | "loading" | "ready" | "error">(initialCatalogueComplete ? "ready" : "idle");
  const catalogueRef = useRef({ articles: bootstrapArticles, complete: initialCatalogueComplete, pending: null as Promise<PublicArticle[]> | null });
  const loadPublicCatalogue = useCallback((): Promise<PublicArticle[]> => {
    const current = catalogueRef.current;
    if (current.complete) return Promise.resolve(current.articles);
    if (current.pending) return current.pending;
    current.pending = fetchJson<{ articles?: PublicArticle[]; homepageCuration?: HomepageCuration }>("/api/public-articles?format=metadata-v2", {}, "完整外刊目录暂时无法加载，请重试。").then(({ response, data }) => {
      if (!response.ok || !Array.isArray(data?.articles)) throw new Error("完整外刊目录暂时无法加载，请重试。");
      current.articles = data.articles;
      if (data.homepageCuration) setHomepageCuration(data.homepageCuration);
      current.complete = true;
      return data.articles;
    }).finally(() => { current.pending = null; });
    return current.pending;
  }, []);
  const ensurePublicCatalogue = useCallback((forSourceLookup = false): Promise<PublicArticle[]> => {
    if (!account.authenticated || isOffline || (forceGuestPreview && !forSourceLookup)) return Promise.resolve(catalogueRef.current.articles);
    if (!catalogueRef.current.complete) setCatalogueStatus("loading");
    return loadPublicCatalogue().then(articles => {
      setPublicArticles(articles); setCatalogueStatus("ready"); return articles;
    }).catch(error => { setCatalogueStatus("error"); throw error; });
  }, [account.authenticated, isOffline, forceGuestPreview, loadPublicCatalogue]);
  const requestPublicCatalogue = useCallback(() => { void ensurePublicCatalogue().catch(() => {}); }, [ensurePublicCatalogue]);

  useEffect(() => {
    let lastCheck = Date.now(), pending = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden || !navigator.onLine || pending || Date.now() - lastCheck < 60_000) return;
      pending = true; lastCheck = Date.now();
      try {
        const response = await fetch("/api/public-articles?format=metadata-v2", { cache: "no-cache", signal: controller.signal });
        if (!response.ok) return;
        const data = await response.json();
        if (!Array.isArray(data.articles) || controller.signal.aborted) return;
        catalogueRef.current.articles = data.articles; catalogueRef.current.complete = true;
        setPublicArticles(previous => JSON.stringify(previous) === JSON.stringify(data.articles) ? previous : data.articles);
        if (data.homepageCuration) setHomepageCuration(data.homepageCuration);
        setCatalogueStatus("ready");
      } catch { /* Keep the visible catalogue during temporary disconnections. */ }
      finally { pending = false; }
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("online", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  useEffect(() => {
    if (isOffline || accountLoading) return;
    let cancelled = false;
    let stopWarmup = () => {};
    let idle = 0;
    let timer = 0;
    const run = () => {
      if (cancelled) return;
      void preparePublicBilling().catch(()=>{});
      // Guest warmup reads only the already-public metadata/images. It neither
      // exposes member controls nor changes the current curated article order.
      void loadPublicCatalogue().then(articles => {
        if (cancelled) return;
        if (!bootstrapArticles.length && !initialCatalogueComplete) { setPublicArticles(articles); setCatalogueStatus("ready"); }
        const ordered = orderHomepageRecommendations(articles, initialHomepageCuration, emptyRecommendationPreferences(), shanghaiDay(new Date().toISOString()));
        const seen = new Set(ordered.map(article => article.id));
        const sources = [...ordered, ...articles.filter(article => !seen.has(article.id))]
          .map((article, index) => coverSource(article, index === 0)).filter((source): source is CoverSource => Boolean(source));
        stopWarmup = warmCovers(sources);
        // Resolve the member catalogue during the workbench/opening, before
        // scrolling into the resource section can trigger its React update.
        if (account.authenticated && !forceGuestPreview) void ensurePublicCatalogue().catch(() => {});
      }).catch(() => { if (!cancelled && !bootstrapArticles.length && !initialCatalogueComplete) setCatalogueStatus("error"); });
    };
    const start = () => {
      // Visible images keep priority in the queue; an offscreen lazy image must not block warmup.
      document.removeEventListener("load", start, true);
      document.removeEventListener("error", start, true);
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(run, { timeout: 1200 });
      else timer = window.setTimeout(run, 100);
    };
    document.addEventListener("load", start, true);
    document.addEventListener("error", start, true);
    start();
    return () => {
      cancelled = true; stopWarmup(); window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
      document.removeEventListener("load", start, true);
      document.removeEventListener("error", start, true);
    };
  }, [account.authenticated, accountLoading, bootstrapArticles.length, initialCatalogueComplete, ensurePublicCatalogue, forceGuestPreview, initialHomepageCuration, isOffline, loadPublicCatalogue]);

  const [article, setArticle] = useState("");
  const [articleUrl, setArticleUrl] = useState("");
  const [importedArticle, setImportedArticle] = useState<ImportedArticle | null>(null);
  const [preloadedExplanations, setPreloadedExplanations] = useState<PublicExplanation[]>([]);
  const [preloadedArticleTranslations, setPreloadedArticleTranslations] = useState<PublicArticleTranslation[]>([]);
  const [activeArticleSource, setActiveArticleSource] = useState<VocabularySourceArticle | undefined>();
  const [importingUrl, setImportingUrl] = useState(false);
  const [articleImagesLocalizing, setArticleImagesLocalizing] = useState(false);
  const [articleImageStatus, setArticleImageStatus] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [openingPublicArticleId, setOpeningPublicArticleId] = useState("");
  const [reading, setReading] = useState(false);
  const [cetEntry, setCetEntry] = useState<CetEntry | null>(null);
  const [homeDemoCompleted, setHomeDemoCompleted] = useState(false);
  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation?.type === "reload" || navigation?.type === "back_forward") setHomeDemoCompleted(true);
  }, []);
  const [sourceSentenceToHighlight, setSourceSentenceToHighlight] = useState("");
  const [sourceWordToHighlight, setSourceWordToHighlight] = useState("");
  const [sourceJumpRequestId, setSourceJumpRequestId] = useState(0);
  const [readerSessionId, setReaderSessionId] = useState(0);
  const [readerInitialViewportAnchor, setReaderInitialViewportAnchor] = useState<ReaderViewportAnchor | null>(null);
  const [error, setError] = useState("");
  const [urlError, setUrlError] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [savedArticles, setSavedArticles] = useState<SavedArticle[]>([]);
  const [temporaryReading, setTemporaryReading] = useState<TemporaryReading | null>(null);
  const publicArticleRequestsRef = useRef(new Map<string, Promise<PublicArticleDetails>>());
  const savedArticleImageRequestsRef = useRef(new Map<string, Promise<SavedArticle>>());
  const importedArticleRef = useRef<ImportedArticle | null>(null);
  const freshImageLocalizationSourceRef = useRef<ImportedArticle | null>(null);
  const freshImageLocalizationRequestRef = useRef(0);
  const imageStatusTimerRef = useRef<number | null>(null);
  const readingRef = useRef(false);
  const readerOriginRef = useRef<ReaderOriginSnapshot | null>(null);
  const publicArticleOriginRef = useRef<{ id: string; cardTop: number } | null>(null);
  const [pendingPublicReturn, setPendingPublicReturn] = useState<{ articleId: string; cardTop: number } | null>(null);
  const homeReturnPositionedRef = useRef(false);
  const approvedReaderBackRef = useRef(false);
  const readerHomeExitPendingRef = useRef(false);
  const preserveImportOnRecoveryExitRef = useRef(false);
  const readerSessionStackRef = useRef<ReaderSessionSnapshot[]>([]);
  const readerViewportAnchorRef = useRef<ReaderViewportAnchor | null>(null);
  const readerViewportCaptureRef = useRef<(() => ReaderViewportReport | null) | null>(null);
  const readingProgressModeRef = useRef<ReadingProgressMode>("other");
  const activeSavedArticleIdRef = useRef<string | null>(null);
  const forceProgressSaveForArticleRef = useRef<string | null>(null);
  const pendingSourceJumpSavedArticleIdRef = useRef<string | null>(null);
  const activeTemporaryUserIdRef = useRef<string | null>(null);
  const progressSaveTimerRef = useRef<number | null>(null);
  const progressSessionRef = useRef<ReadingProgressSession>({
    startedAt: 0,
    baselineAnchor: null,
    lastAnchor: null,
    cumulativeTravel: 0,
    rapidScanPending: false,
    lastReport: null,
  });
  const normalizedArticleBodyCacheRef = useRef(new Map<string, string>());
  const articleSourceIndexCacheRef = useRef(new Map<string, SourceSentenceIndex>());

  useEffect(() => {
    importedArticleRef.current = importedArticle;
  }, [importedArticle]);

  useEffect(() => {
    if (
      articleImagesLocalizing
      && importedArticle !== freshImageLocalizationSourceRef.current
    ) {
      freshImageLocalizationRequestRef.current += 1;
      freshImageLocalizationSourceRef.current = null;
      setArticleImagesLocalizing(false);
      setArticleImageStatus("");
    }
  }, [articleImagesLocalizing, importedArticle]);

  useEffect(() => () => {
    if (imageStatusTimerRef.current !== null) window.clearTimeout(imageStatusTimerRef.current);
  }, []);
  const pendingHomeScrollRef = useRef<number | null>(null);
  const cetHomeScrollRef = useRef(0);
  const initialHomePositionedRef = useRef(false);
  const readerHistoryDepthRef = useRef(0);

  useLayoutEffect(() => {
    if (cetEntry) return;
    if (reading && sourceSentenceToHighlight) {
      return;
    }
    if (!reading && (pendingPublicReturn || homeReturnPositionedRef.current)) return;
    if (!reading && pendingHomeScrollRef.current !== null) {
      const scrollY = pendingHomeScrollRef.current;
      pendingHomeScrollRef.current = null;
      const frameId = window.requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
        homeReturnPositionedRef.current = true;
      });
      return () => window.cancelAnimationFrame(frameId);
    }
    if (!reading && !initialHomePositionedRef.current) {
      initialHomePositionedRef.current = true;
      let secondFrameId = 0;
      const firstFrameId = window.requestAnimationFrame(() => {
        secondFrameId = window.requestAnimationFrame(() => {
          window.scrollTo({ top: 0, left: 0, behavior: "auto" });
        });
      });
      return () => {
        window.cancelAnimationFrame(firstFrameId);
        if (secondFrameId) window.cancelAnimationFrame(secondFrameId);
      };
    }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [cetEntry, pendingPublicReturn, reading, sourceSentenceToHighlight]);

  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useEffect(() => {
    readingRef.current = reading;
  }, [reading]);

  useEffect(() => {
    const refreshSavedArticles = (event?: Event) => {
      const kinds = event ? accountDataEventKinds(event) : [];
      if (kinds.length > 0 && !kinds.includes("article") && !kinds.includes("reading_state")) return;
      setSavedArticles(getSavedArticles());
    };
    refreshSavedArticles();
    window.addEventListener(ACCOUNT_DATA_MERGED_EVENT, refreshSavedArticles);
    return () => window.removeEventListener(ACCOUNT_DATA_MERGED_EVENT, refreshSavedArticles);
  }, [accountLoading, continuityOwner]);

  useEffect(() => {
    const userId = continuityOwner === "guest" ? "" : continuityOwner;
    setTemporaryReading(userId ? readTemporaryReading(userId) : null);
  }, [accountLoading, continuityOwner]);

  useEffect(() => {
    if (!sourceSentenceToHighlight) {
      setSourceWordToHighlight("");
    }
  }, [sourceSentenceToHighlight]);

  const cancelPendingReadingProgress = useCallback(() => {
    if (progressSaveTimerRef.current !== null) {
      window.clearTimeout(progressSaveTimerRef.current);
      progressSaveTimerRef.current = null;
    }
  }, []);

  const beginReadingProgressSession = useCallback((initialAnchor: ReaderViewportAnchor | null) => {
    cancelPendingReadingProgress();
    progressSessionRef.current = {
      startedAt: Date.now(),
      baselineAnchor: initialAnchor,
      lastAnchor: initialAnchor,
      cumulativeTravel: 0,
      rapidScanPending: false,
      lastReport: null,
    };
  }, [cancelPendingReadingProgress]);

  const flushReadingProgress = useCallback(() => {
    cancelPendingReadingProgress();
    const session = progressSessionRef.current;
    const report = readerViewportCaptureRef.current?.() ?? session.lastReport;
    if (!report) return;
    readerViewportAnchorRef.current = report.anchor;
    session.lastAnchor = report.anchor;
    session.lastReport = report;
    if (report.activity.rapidScroll) session.rapidScanPending = true;
    const savedArticleId = activeSavedArticleIdRef.current;
    if (!savedArticleId || readingProgressModeRef.current !== "saved-entry") return;
    if (shouldRestartSavedArticleOnExit(report.activity, session.rapidScanPending)) {
      resetArticleReadingProgress(savedArticleId);
    }
  }, [cancelPendingReadingProgress]);

  useEffect(() => {
    const handlePageHide = () => flushReadingProgress();
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      flushReadingProgress();
    };
  }, [flushReadingProgress]);

  const enterReader = useCallback((originKind: ReaderOriginKind, progressMode?: ReadingProgressMode, bookId?: string) => {
    readingProgressModeRef.current = progressMode ?? (usesSavedArticleRestartPolicy(originKind)
      ? "saved-entry"
      : originKind === "vocabulary"
        ? "vocabulary-source"
        : "other");
    beginReadingProgressSession(readerViewportAnchorRef.current);
    if (!readingRef.current) {
      homeReturnPositionedRef.current = false;
      const publicOrigin = originKind === "public-article" ? publicArticleOriginRef.current : null;
      readerOriginRef.current = {
        kind: originKind,
        scrollY: window.scrollY,
        capturedAt: Date.now(),
        ...(publicOrigin ? { publicArticleId: publicOrigin.id, cardTop: publicOrigin.cardTop } : {}),
      };
      publicArticleOriginRef.current = null;
      readerSessionStackRef.current = [];
      readerHistoryDepthRef.current = 1;
      const url = new URL(window.location.href);
      const resumeBook = bookId && url.searchParams.get("book") === bookId && window.history.state?.[READER_HISTORY_STATE_KEY] === 1;
      if (!resumeBook) {
        if (bookId) {
          if (url.searchParams.has("book")) {
            url.searchParams.delete("book");
            window.history.replaceState(window.history.state, "", url);
          }
          url.searchParams.set("book", bookId);
        }
        window.history.pushState({ ...(window.history.state ?? {}), [READER_HISTORY_STATE_KEY]: 1 }, "", url);
      }
    }
    setReaderSessionId((sessionId) => sessionId + 1);
    setReading(true);
  }, [beginReadingProgressSession]);

  const captureCurrentReaderSession = useCallback((): ReaderSessionSnapshot => ({
    article,
    importedArticle,
    preloadedExplanations,
    preloadedArticleTranslations,
    articleSource: activeArticleSource,
    sourceSentenceToHighlight,
    sourceWordToHighlight,
    sourceJumpRequestId,
    viewportAnchor: readerViewportAnchorRef.current,
    savedArticleId: activeSavedArticleIdRef.current,
    temporaryUserId: activeTemporaryUserIdRef.current,
    progressMode: readingProgressModeRef.current,
  }), [
    activeArticleSource,
    article,
    importedArticle,
    preloadedExplanations,
    preloadedArticleTranslations,
    sourceJumpRequestId,
    sourceSentenceToHighlight,
    sourceWordToHighlight,
  ]);

  const pushCurrentReaderSession = useCallback(() => {
    if (!readingRef.current) return;
    flushReadingProgress();
    readerSessionStackRef.current = [
      ...readerSessionStackRef.current,
      captureCurrentReaderSession(),
    ].slice(-MAX_READER_SESSION_DEPTH);
    readerHistoryDepthRef.current += 1;
    window.history.pushState(
      { ...(window.history.state ?? {}), [READER_HISTORY_STATE_KEY]: readerHistoryDepthRef.current },
      "",
      window.location.href,
    );
  }, [captureCurrentReaderSession, flushReadingProgress]);

  const restoreReaderSession = useCallback((snapshot: ReaderSessionSnapshot) => {
    setArticle(snapshot.article);
    setImportedArticle(snapshot.importedArticle);
    setPreloadedExplanations(snapshot.preloadedExplanations);
    setPreloadedArticleTranslations(snapshot.preloadedArticleTranslations);
    setActiveArticleSource(snapshot.articleSource);
    setSourceSentenceToHighlight(snapshot.sourceSentenceToHighlight);
    setSourceWordToHighlight(snapshot.sourceWordToHighlight);
    setSourceJumpRequestId(snapshot.sourceJumpRequestId);
    setReaderInitialViewportAnchor(snapshot.viewportAnchor);
    readerViewportAnchorRef.current = snapshot.viewportAnchor;
    activeSavedArticleIdRef.current = snapshot.savedArticleId;
    activeTemporaryUserIdRef.current = snapshot.temporaryUserId;
    readingProgressModeRef.current = snapshot.progressMode;
    beginReadingProgressSession(snapshot.viewportAnchor);
    setReaderSessionId((sessionId) => sessionId + 1);
    setError("");
  }, [beginReadingProgressSession]);

  const continuityRestored = useRef(false);
  useEffect(() => {
    if (accountLoading || continuityRestored.current || forceGuestPreview || forceMemberPreview) return;
    let cancelled = false;
    void initializeLearningStorage().then(() => {
      if (cancelled) return;
      continuityRestored.current = true;
      if (!isRefreshNavigation() || new URL(window.location.href).searchParams.has("book")) return;
      const saved = readRefreshState<{ reader?: ReaderSessionSnapshot; bookId?: string; cet?: CetEntry; origin?: ReaderOriginSnapshot; scrollY?: number }>("page", continuityOwner, true);
      if (!saved) return;
      setHomeDemoCompleted(true);
      if (saved.bookId) {
        const book = getSavedArticles().find(item => item.id === saved.bookId && item.importedArticle?.book);
        if (book) handleOpenSavedArticle(book);
      } else if (saved.reader && typeof saved.reader.article === "string" && Array.isArray(saved.reader.preloadedExplanations) && Array.isArray(saved.reader.preloadedArticleTranslations)) {
        restoreReaderSession(saved.reader);
        readerOriginRef.current = saved.origin ?? null;
        readingRef.current = true;
        setReading(true);
      } else if (saved.cet?.paperId) setCetEntry(saved.cet);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [accountLoading, continuityOwner, forceGuestPreview, forceMemberPreview, restoreReaderSession]);

  useEffect(() => {
    if (accountLoading || forceGuestPreview || forceMemberPreview) return;
    const save = () => {
      if (!continuityRestored.current) return;
      const snapshot = reading ? captureCurrentReaderSession() : undefined;
      if (snapshot?.importedArticle?.book && snapshot.savedArticleId) {
        writeRefreshState("page", continuityOwner, { bookId: snapshot.savedArticleId });
        return;
      }
      if (snapshot) {
        snapshot.viewportAnchor = readerViewportCaptureRef.current?.()?.anchor ?? readerViewportAnchorRef.current;
        // Restoring the viewport must not repeat an old vocabulary jump.
        snapshot.sourceSentenceToHighlight = ""; snapshot.sourceWordToHighlight = "";
      }
      writeRefreshState("page", continuityOwner, { reader: snapshot, cet: cetEntry, origin: readerOriginRef.current });
    };
    const hidden = () => { if (document.hidden) save(); };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", save); document.removeEventListener("visibilitychange", hidden); };
  }, [accountLoading, captureCurrentReaderSession, cetEntry, continuityOwner, forceGuestPreview, forceMemberPreview, reading]);

  const leaveReaderToHome = useCallback(() => {
    flushReadingProgress();
    const preserveImport = preserveImportOnRecoveryExitRef.current;
    preserveImportOnRecoveryExitRef.current = false;
    const origin = readerOriginRef.current;
    if (homeVariant === "book" && origin?.publicArticleId && origin.cardTop !== undefined) {
      setPendingPublicReturn({ articleId: origin.publicArticleId, cardTop: origin.cardTop });
      pendingHomeScrollRef.current = null;
    } else {
      pendingHomeScrollRef.current = origin?.scrollY ?? 0;
      setPendingPublicReturn(null);
    }
    readerOriginRef.current = null;
    readerSessionStackRef.current = [];
    readerHistoryDepthRef.current = 0;
    readerViewportAnchorRef.current = null;
    activeSavedArticleIdRef.current = null;
    activeTemporaryUserIdRef.current = null;
    readingProgressModeRef.current = "other";
    setReaderInitialViewportAnchor(null);
    setHomeDemoCompleted(true);
    setSavedArticles(getSavedArticles());
    if (!preserveImport) {
      setArticle("");
      setImportedArticle(null);
    }
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(undefined);
    setSourceSentenceToHighlight("");
    setSourceWordToHighlight("");
    setError("");
    setReading(false);
  }, [flushReadingProgress, homeVariant]);

  const capturePublicArticleOrigin = useCallback((id: string, cardTop: number) => {
    publicArticleOriginRef.current = { id, cardTop };
  }, []);

  const finishPublicArticleReturn = useCallback(() => {
    homeReturnPositionedRef.current = true;
    setPendingPublicReturn(null);
  }, []);

  const leaveOrRestoreReader = useCallback(() => {
    flushReadingProgress();
    const previousSession = readerSessionStackRef.current.pop();
    if (previousSession) {
      restoreReaderSession(previousSession);
      return;
    }
    leaveReaderToHome();
  }, [flushReadingProgress, leaveReaderToHome, restoreReaderSession]);

  useEffect(() => {
    const handlePopState = () => {
      if (!readingRef.current) return;
      const originKind = readerOriginRef.current?.kind;
      const importedUnsaved = (originKind === "pasted-text" || originKind === "url-import")
        && !findSavedArticle(article);
      if (!approvedReaderBackRef.current && importedUnsaved) {
        const leaveUnsaved = window.confirm("这篇导入文章还没有保存。确定不保存并离开当前文章吗？\n\n浏览器返回会回到上一篇文章；取消后可以留在当前文章中先保存。");
        if (!leaveUnsaved) {
          window.history.pushState(
            { ...(window.history.state ?? {}), [READER_HISTORY_STATE_KEY]: readerHistoryDepthRef.current },
            "",
            window.location.href,
          );
          return;
        }
      }
      approvedReaderBackRef.current = false;
      if (readerHomeExitPendingRef.current) {
        readerHomeExitPendingRef.current = false;
        leaveReaderToHome();
        return;
      }
      readerHistoryDepthRef.current = Math.max(0, readerHistoryDepthRef.current - 1);
      leaveOrRestoreReader();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [article, leaveOrRestoreReader, leaveReaderToHome]);

  const handleReaderBack = useCallback(() => {
    if (readerHistoryDepthRef.current > 0) {
      approvedReaderBackRef.current = true;
      readerHomeExitPendingRef.current = true;
      window.history.go(-readerHistoryDepthRef.current);
      return;
    }
    leaveReaderToHome();
  }, [leaveReaderToHome]);

  const handleReaderRecoveryBack = useCallback(() => {
    const kind = readerOriginRef.current?.kind;
    // The failed Reader cannot offer its usual save-before-exit flow. Keep an
    // imported draft in the homepage input rather than discarding or uploading it.
    preserveImportOnRecoveryExitRef.current = kind === "pasted-text" || kind === "url-import";
    handleReaderBack();
  }, [handleReaderBack]);

  const handleReaderViewportCaptureChange = useCallback((capture: (() => ReaderViewportReport | null) | null) => {
    readerViewportCaptureRef.current = capture;
  }, []);

  const handleReaderViewportAnchorChange = useCallback((report: ReaderViewportReport) => {
    const { anchor, activity } = report;
    readerViewportAnchorRef.current = anchor;
    const forcedSavedArticleId = forceProgressSaveForArticleRef.current;
    if (forcedSavedArticleId) {
      forceProgressSaveForArticleRef.current = null;
      saveArticleReadingProgress(forcedSavedArticleId, anchor);
      beginReadingProgressSession(anchor);
      return;
    }
    if (!activeSavedArticleIdRef.current && !activeTemporaryUserIdRef.current) return;
    const session = progressSessionRef.current;
    session.lastReport = report;
    if (activity.rapidScroll) session.rapidScanPending = true;
    const now = Date.now();
    if (!session.startedAt) {
      beginReadingProgressSession(anchor);
      return;
    }
    if (!session.baselineAnchor || now - session.startedAt < PROGRESS_INITIAL_SETTLE_MS) {
      session.baselineAnchor = anchor;
      session.lastAnchor = anchor;
      return;
    }

    const lastScrollY = session.lastAnchor?.scrollY ?? anchor.scrollY;
    session.cumulativeTravel += Math.abs(anchor.scrollY - lastScrollY);
    session.lastAnchor = anchor;
    if (progressSaveTimerRef.current !== null) window.clearTimeout(progressSaveTimerRef.current);
    progressSaveTimerRef.current = null;

    const enoughTime = now - session.startedAt >= PROGRESS_MIN_SESSION_MS;
    const enoughTravel = session.cumulativeTravel >= window.innerHeight * PROGRESS_MIN_TRAVEL_VIEWPORT_RATIO;
    const enoughForwardProgress = anchor.scrollY - session.baselineAnchor.scrollY
      >= window.innerHeight * PROGRESS_MIN_FORWARD_VIEWPORT_RATIO;
    const enoughNormalProgress = enoughTime && enoughTravel && enoughForwardProgress;
    const needsSpecialDwell = readingProgressModeRef.current === "saved-entry"
      && (session.rapidScanPending || activity.atBottom);
    if (!enoughNormalProgress && !needsSpecialDwell) return;

    progressSaveTimerRef.current = window.setTimeout(() => {
      progressSaveTimerRef.current = null;
      const currentSession = progressSessionRef.current;
      if (document.visibilityState !== "visible" || currentSession.lastReport !== report) return;
      const liveReport = readerViewportCaptureRef.current?.() ?? report;
      if (
        liveReport.activity.settledAt === 0
        || Math.abs(liveReport.anchor.scrollY - anchor.scrollY) > 1
      ) return;
      const savedArticleId = activeSavedArticleIdRef.current;
      if (savedArticleId && readingProgressModeRef.current === "saved-entry" && liveReport.activity.atBottom) {
        resetArticleReadingProgress(savedArticleId);
        progressSessionRef.current = {
          startedAt: Date.now(),
          baselineAnchor: anchor,
          lastAnchor: anchor,
          cumulativeTravel: 0,
          rapidScanPending: false,
          lastReport: report,
        };
        return;
      }
      currentSession.rapidScanPending = false;
      if (savedArticleId && enoughNormalProgress) {
        saveArticleReadingProgress(savedArticleId, anchor);
      } else if (activeTemporaryUserIdRef.current && enoughNormalProgress) {
        setTemporaryReading(updateTemporaryReadingProgress(activeTemporaryUserIdRef.current, anchor));
      }
      if (enoughNormalProgress) {
        progressSessionRef.current = {
          startedAt: Date.now(),
          baselineAnchor: anchor,
          lastAnchor: anchor,
          cumulativeTravel: 0,
          rapidScanPending: false,
          lastReport: report,
        };
      }
    }, READING_PROGRESS_STABLE_DWELL_MS);
  }, [beginReadingProgressSession]);

  async function consumeGuestImport(kind: "text" | "url"): Promise<boolean> {
    if (account.authenticated) return true;
    try {
      const response = await fetch("/api/usage/guest-import", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-context-action-id": crypto.randomUUID(),
        },
        body: JSON.stringify({ kind }),
      });
      const data = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) {
        const message = data?.error || "游客导入次数校验失败，请稍后重试。";
        if (response.status === 401 || response.status === 429) requireAccount(message);
        if (kind === "url") setUrlError(message);
        else setError(message);
        return false;
      }
      return true;
    } catch {
      const message = "暂时无法确认游客导入次数，请稍后重试。";
      if (kind === "url") setUrlError(message);
      else setError(message);
      return false;
    }
  }

  async function handleStartReading() {
    const trimmedArticle = article.trim();

    if (!trimmedArticle) {
      setError("");
      return;
    }

    if (!hasClickableWords(trimmedArticle)) {
      setError("文章中没有可点击的英文单词。");
      return;
    }

    if (!(await consumeGuestImport("text"))) return;

    setError("");
    setSourceSentenceToHighlight("");
    setImportedArticle(null);
    setPreloadedExplanations([]);
    setActiveArticleSource(undefined);
    activeSavedArticleIdRef.current = null;
    const userId = account.authenticated ? account.profile?.userId ?? "" : "";
    activeTemporaryUserIdRef.current = userId || null;
    if (userId) setTemporaryReading(writeTemporaryReading(userId, trimmedArticle, null));
    readerViewportAnchorRef.current = null;
    setReaderInitialViewportAnchor(null);
    enterReader("pasted-text");
  }

  function handleOpenDemoArticle(demoArticle: ImportedArticle) {
    void primeLeadingArticleImage(demoArticle);
    setArticle(demoArticle.text);
    setImportedArticle(demoArticle);
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(undefined);
    setSourceSentenceToHighlight("");
    setError("");
    activeSavedArticleIdRef.current = null;
    readerViewportAnchorRef.current = null;
    setReaderInitialViewportAnchor(null);
    enterReader("demo");
  }

  async function fetchUrlImport(): Promise<{ article: ImportedArticle; imageLocalizationToken: string } | null> {
    const url = articleUrl.trim();

    if (!url) {
      setUrlError("");
      return null;
    }
    if (isOffline) {
      setUrlError("当前离线，网址导入需要联网。你仍可粘贴文章或打开本机保存的文章。");
      return null;
    }

    setUrlError("");

    try {
      const response = await fetch("/api/import-url", {
        method: "POST",
        signal: AbortSignal.timeout(35_000),
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url }),
      });
      const data = await response.json() as {
        article?: ImportedArticle;
        imageLocalizationToken?: string;
        error?: string;
      };

      if (!response.ok || !data?.article?.text?.trim()) {
        throw new Error(data?.error || "网址导入失败，请稍后重试。");
      }

      if (!hasClickableWords(data.article.text)) {
        throw new Error("导入的正文里没有可点击的英文单词。");
      }

      setUrlError("");
      return {
        article: data.article,
        imageLocalizationToken: data.imageLocalizationToken ?? "",
      };
    } catch (importError) {
      setUrlError(importError instanceof Error && importError.name === "TimeoutError"
        ? "读取超时，请稍后重试。"
        : importError instanceof TypeError ? "网络连接暂时中断，请稍后重试。"
          : importError instanceof SyntaxError ? "网址读取暂时失败，请稍后重试。"
            : importError instanceof Error ? importError.message : "网址导入失败，请稍后重试。");
      return null;
    }
  }

  function settleImageStatus(message: string, duration = 4800) {
    setArticleImageStatus(message);
    if (imageStatusTimerRef.current !== null) window.clearTimeout(imageStatusTimerRef.current);
    imageStatusTimerRef.current = window.setTimeout(() => {
      imageStatusTimerRef.current = null;
      setArticleImageStatus("");
    }, duration);
  }

  async function requestFreshImportedArticleImageLocalization(
    sourceArticle: ImportedArticle,
    imageLocalizationToken: string,
  ): Promise<ImageLocalizationResult> {
    try {
      const response = await fetch("/api/article-images/localize", {
        method: "POST",
        signal: AbortSignal.timeout(60_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ article: sourceArticle, freshImport: true, imageLocalizationToken }),
      });
      const data = await response.json().catch(() => null) as {
        article?: ImportedArticle;
        localized?: number;
        removed?: number;
        failures?: Array<{ src: string; error: string }>;
      } | null;
      if (!response.ok || !data?.article) throw new Error("图片保存请求失败");
      return {
        article: data.article,
        localized: data.localized ?? 0,
        removed: data.removed ?? data.failures?.length ?? 0,
      };
    } catch {
      const articleWithoutExternalImages: ImportedArticle = {
        ...sourceArticle,
        blocks: sourceArticle.blocks.filter(
          (block) => !(block.type === "image" && block.src && isExternalArticleImageUrl(block.src)),
        ),
      };
      return {
        article: articleWithoutExternalImages,
        localized: 0,
        removed: sourceArticle.blocks.length - articleWithoutExternalImages.blocks.length,
      };
    }
  }

  async function prepareFreshImportedArticle(
    sourceArticle: ImportedArticle,
    imageLocalizationToken: string,
  ): Promise<PreparedImportedArticle> {
    const requestId = freshImageLocalizationRequestRef.current + 1;
    freshImageLocalizationRequestRef.current = requestId;
    freshImageLocalizationSourceRef.current = null;
    setArticleImagesLocalizing(false);
    setArticleImageStatus("");
    if (isOffline || !hasExternalImportedArticleImages(sourceArticle)) return { article: sourceArticle };

    const pending = requestFreshImportedArticleImageLocalization(sourceArticle, imageLocalizationToken);
    const prepared = await waitForFastImageLocalization(pending);
    if (prepared.mode === "fast") {
      return { article: prepared.value.article, completed: prepared.value };
    }
    return {
      article: sourceArticle,
      background: { requestId, sourceArticle, pending: prepared.pending },
    };
  }

  function settleImageLocalizationResult(result: ImageLocalizationResult) {
    if (result.removed > 0) {
      settleImageStatus(`已保存 ${result.localized} 张配图，${result.removed} 张未能保留；正文不受影响。`);
    } else {
      setArticleImageStatus("");
    }
  }

  function watchBackgroundImageLocalization(background: NonNullable<PreparedImportedArticle["background"]>) {
    const { requestId, sourceArticle, pending } = background;
    if (freshImageLocalizationRequestRef.current !== requestId) return;
    freshImageLocalizationSourceRef.current = sourceArticle;
    setArticleImagesLocalizing(true);
    settleImageStatus("图片正在保存中。受原网址稳定性影响，部分图片可能保存失败；不影响正文阅读。", 2000);
    void pending.then((result) => {
      if (freshImageLocalizationRequestRef.current !== requestId) return;
      const nextArticle = result.article;
      if (importedArticleRef.current === sourceArticle) {
        importedArticleRef.current = nextArticle;
        setImportedArticle(nextArticle);
        void primeLeadingArticleImage(nextArticle);
        const temporaryUserId = activeTemporaryUserIdRef.current;
        if (temporaryUserId) {
          setTemporaryReading(writeTemporaryReading(
            temporaryUserId,
            nextArticle.text,
            nextArticle,
            readerViewportAnchorRef.current,
          ));
        }
      }

      const savedCopy = findSavedArticle(sourceArticle.text);
      if (savedCopy) setSavedArticles(replaceSavedArticleImportedArticle(savedCopy.id, nextArticle));
      setArticleImagesLocalizing(false);
      freshImageLocalizationSourceRef.current = null;
      settleImageLocalizationResult(result);
    });
  }

  function openImportedUrlArticle(nextArticle: ImportedArticle, prepared?: PreparedImportedArticle) {
    importedArticleRef.current = nextArticle;
    setArticle(nextArticle.text);
    setImportedArticle(nextArticle);
    void primeLeadingArticleImage(nextArticle);
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(undefined);
    setSourceSentenceToHighlight("");
    setError("");
    setUrlError("");
    activeSavedArticleIdRef.current = null;
    const userId = account.authenticated ? account.profile?.userId ?? "" : "";
    activeTemporaryUserIdRef.current = userId || null;
    if (userId) setTemporaryReading(writeTemporaryReading(userId, nextArticle.text, nextArticle));
    readerViewportAnchorRef.current = null;
    setReaderInitialViewportAnchor(null);
    enterReader("url-import");
    if (prepared?.completed) settleImageLocalizationResult(prepared.completed);
    if (prepared?.background) watchBackgroundImageLocalization(prepared.background);
  }

  async function handleImportDocument(file: File, progress: (message: string) => void, asBook = false) {
    if (!requireAccount("登录后才能导入文档并保存到我的文章。")) return;
    const owner = account.profile?.userId;
    const { prepareDocument } = await import("@/lib/documentClient");
    const document = await prepareDocument(file, progress);
    if (asBook) document.book = true;
    const response = await fetch("/api/auth/session", { cache: "no-store" });
    const session = await response.json();
    if (!response.ok || !owner || !session.account?.authenticated || session.account?.profile?.userId !== owner
      || getLearningStorage().getItem("context-reader:local-account-owner:v1") !== owner) throw new Error("账号已变化或暂时离线，请重新导入文档。");
    const saved = saveArticle(document.text, "", document);
    await flushLearningStorage();
    setSavedArticles(saved);
    const record = saved.find(item => item.body === document.text);
    if (record) handleOpenSavedArticle(record);
  }

  async function handleImportUrl() {
    if (importingUrl) return;
    setImportingUrl(true);
    try {
      const imported = await fetchUrlImport();
      if (!imported || !(await consumeGuestImport("url"))) return;
      const prepared = await prepareFreshImportedArticle(imported.article, imported.imageLocalizationToken);
      openImportedUrlArticle(prepared.article, prepared);
    } finally {
      setImportingUrl(false);
    }
  }

  async function handleOcrImage(file: File | null) {
    if (file && !requireAccount("图片 OCR 会产生上游成本，登录后才能使用。")) return;
    if (!file) {
      return;
    }

    setOcrLoading(true);
    setOcrError("");

    try {
      const [imageDataUrl, textResult, layoutResult] = await Promise.all([
        readFileAsDataUrl(file),
        requestImageText(file).then(
          (text) => ({ ok: true as const, text }),
          (error) => ({ ok: false as const, error: error instanceof Error ? error.message : "OCR 识别失败。" }),
        ),
        requestImageLayoutWords(file).then(
          (words) => ({ ok: true as const, words }),
          (error) => ({ ok: false as const, error: error instanceof Error ? error.message : "图片词框识别失败。" }),
        ),
      ]);

      const layoutWords = layoutResult.ok ? layoutResult.words : [];
      const recognizedText = textResult.ok ? textResult.text : textFromLayoutWords(layoutWords);
      if (!recognizedText.trim()) {
        throw new Error(textResult.ok ? layoutResult.ok ? "图片中没有识别到英文。" : layoutResult.error : textResult.error);
      }

      setArticle(recognizedText);
      setImportedArticle({
        title: file.name.replace(/\.[^.]+$/, "") || "图片阅读",
        url: "",
        siteName: "本地图片",
        text: recognizedText,
        blocks: [
          {
            id: `uploaded-image-${Date.now()}`,
            type: "image",
            src: imageDataUrl,
            alt: file.name,
            layoutWords,
            layoutError: layoutResult.ok ? "" : layoutResult.error,
          },
        ],
      });
      setPreloadedExplanations([]);
      setPreloadedArticleTranslations([]);
      setActiveArticleSource(undefined);
      setSourceSentenceToHighlight("");
      setError("");
      activeSavedArticleIdRef.current = null;
      readerViewportAnchorRef.current = null;
      setReaderInitialViewportAnchor(null);
      enterReader("pasted-text");
    } catch (ocrImageError) {
      setOcrError(ocrImageError instanceof Error ? ocrImageError.message : "OCR 识别失败，请稍后重试。");
    } finally {
      setOcrLoading(false);
    }
  }

  async function localizeSavedArticleImages(savedArticle: SavedArticle): Promise<SavedArticle> {
    if (isOffline || !hasExternalImportedArticleImages(savedArticle.importedArticle)) return savedArticle;
    const pending = savedArticleImageRequestsRef.current.get(savedArticle.id);
    if (pending) return pending;

    const request = (async () => {
      try {
        const response = await fetch("/api/article-images/localize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ article: savedArticle.importedArticle }),
        });
        const data = await response.json().catch(() => null) as {
          article?: ImportedArticle;
          localized?: number;
          failures?: Array<{ src: string; error: string }>;
        } | null;
        if (!response.ok || !data?.article || !data.localized) return savedArticle;
        const nextArticles = replaceSavedArticleImportedArticle(savedArticle.id, data.article);
        setSavedArticles(nextArticles);
        return nextArticles.find((article) => article.id === savedArticle.id) ?? savedArticle;
      } catch {
        return savedArticle;
      } finally {
        savedArticleImageRequestsRef.current.delete(savedArticle.id);
      }
    })();
    savedArticleImageRequestsRef.current.set(savedArticle.id, request);
    return request;
  }

  function handleOpenSavedArticle(savedArticle: SavedArticle) {
    const touchedArticles = touchSavedArticle(savedArticle.id);
    const openedArticle = touchedArticles.find((item) => item.id === savedArticle.id) ?? savedArticle;
    setSavedArticles(touchedArticles);
    setSourceWordToHighlight("");
    setArticle(openedArticle.body);
    setImportedArticle(openedArticle.importedArticle ?? null);
    void primeLeadingArticleImage(openedArticle.importedArticle ?? null);
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(undefined);
    setSourceSentenceToHighlight("");
    setError("");
    activeSavedArticleIdRef.current = savedArticle.id;
    activeTemporaryUserIdRef.current = null;
    readerViewportAnchorRef.current = openedArticle.readingProgress ?? null;
    setReaderInitialViewportAnchor(openedArticle.readingProgress ?? null);
    enterReader("saved-article", undefined, openedArticle.importedArticle?.book ? savedArticle.id : undefined);

    if (openedArticle.importedArticle?.book) return;

    // Opening a saved article must never wait on a historical media migration.
    // Production data is repaired in bulk; a browser-only legacy copy repairs
    // quietly after Reader is already interactive and then follows normal sync.
    void localizeSavedArticleImages(openedArticle).then((localizedArticle) => {
      if (
        localizedArticle.importedArticle
        && localizedArticle !== openedArticle
        && activeSavedArticleIdRef.current === savedArticle.id
      ) {
        setImportedArticle(localizedArticle.importedArticle);
        void primeLeadingArticleImage(localizedArticle.importedArticle);
      }
    });
  }

  useEffect(() => {
    if (accountLoading || continuityOwner === "guest" || reading) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("book");
    const saved = id && savedArticles.find(item => item.id === id && item.importedArticle?.book);
    if (!saved) return;
    handleOpenSavedArticle(saved);
  }, [accountLoading, continuityOwner, reading, savedArticles]);

  function handleOpenSavedArticleFromReader(savedArticle: SavedArticle) {
    pushCurrentReaderSession();
    handleOpenSavedArticle(savedArticle);
  }

  async function handleOpenImportedArticleFromReader(
    nextText: string,
    nextImportedArticle: ImportedArticle | null,
    kind: "text" | "url",
    imageLocalizationToken = "",
  ): Promise<boolean> {
    const trimmedArticle = nextText.trim();
    if (!trimmedArticle || !hasClickableWords(trimmedArticle)) {
      setError("文章中没有可点击的英文单词。");
      return false;
    }
    if (!(await consumeGuestImport(kind))) return false;

    const prepared = kind === "url" && nextImportedArticle
      ? await prepareFreshImportedArticle(nextImportedArticle, imageLocalizationToken)
      : undefined;
    if (prepared) nextImportedArticle = prepared.article;

    pushCurrentReaderSession();
    setArticle(trimmedArticle);
    importedArticleRef.current = nextImportedArticle;
    setImportedArticle(nextImportedArticle);
    if (nextImportedArticle) void primeLeadingArticleImage(nextImportedArticle);
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(undefined);
    setSourceSentenceToHighlight("");
    setSourceWordToHighlight("");
    setError("");
    setUrlError("");
    activeSavedArticleIdRef.current = null;
    const userId = account.authenticated ? account.profile?.userId ?? "" : "";
    activeTemporaryUserIdRef.current = userId || null;
    if (userId) setTemporaryReading(writeTemporaryReading(userId, trimmedArticle, nextImportedArticle));
    readerViewportAnchorRef.current = null;
    setReaderInitialViewportAnchor(null);
    enterReader(kind === "url" ? "url-import" : "pasted-text");
    if (prepared?.completed) settleImageLocalizationResult(prepared.completed);
    if (prepared?.background) watchBackgroundImageLocalization(prepared.background);
    return true;
  }

  function handleOpenTemporaryReading(record: TemporaryReading) {
    importedArticleRef.current = record.importedArticle;
    setArticle(record.body);
    setImportedArticle(record.importedArticle);
    void primeLeadingArticleImage(record.importedArticle);
    setPreloadedExplanations([]);
    setPreloadedArticleTranslations([]);
    setActiveArticleSource(record.sourceArticle);
    setSourceSentenceToHighlight("");
    setError("");
    activeSavedArticleIdRef.current = null;
    const userId = account.authenticated ? account.profile?.userId ?? "" : "";
    activeTemporaryUserIdRef.current = userId || null;
    readerViewportAnchorRef.current = record.readingProgress;
    setReaderInitialViewportAnchor(record.readingProgress);
    enterReader("temporary-article");
  }

  const loadPublicArticle = useCallback((id: string): Promise<PublicArticleDetails> => {
    const existingRequest = publicArticleRequestsRef.current.get(id);
    if (existingRequest) {
      return existingRequest;
    }

    const request = fetchJson<{ article?: PublicArticleDetails; error?: string }>(
      `/api/public-articles/${encodeURIComponent(id)}`,
      {},
      "公开文章读取失败，请稍后重试。",
      {
        operation: "public_article_open",
        metadata: { articleId: id },
      },
    ).then(({ response, data }) => {
      if (!response.ok || !data?.article?.body?.trim()) {
        throw new Error(data?.error || "公开文章读取失败，请稍后重试。");
      }
      return data.article;
    }).catch((loadError) => {
      publicArticleRequestsRef.current.delete(id);
      throw loadError;
    });

    publicArticleRequestsRef.current.set(id, request);
    return request;
  }, []);

  const handlePrefetchPublicArticle = useCallback((id: string) => {
    void loadPublicArticle(id).catch(() => {
      // Prefetch failure stays silent; an explicit click retries and reports the error.
    });
  }, [loadPublicArticle]);

  function applyPublicArticle(publicArticle: PublicArticleDetails, fallbackId: string) {
    // The server has already resolved the shared media rule: retain editorial
    // images, or add the homepage cover once when the article has no body image.
    const sourceArticle = publicArticle.importedArticle ?? null;
    void primeLeadingArticleImage(sourceArticle);
    setArticle(publicArticle.body);
    setImportedArticle(sourceArticle);
    setPreloadedExplanations(publicArticle.explanations ?? []);
    setPreloadedArticleTranslations(publicArticle.articleTranslations ?? []);
    setActiveArticleSource({
      kind: "public",
      id: publicArticle.id || fallbackId,
      title: publicArticle.title || initialPublicArticles.find((item) => item.id === fallbackId)?.title || "",
    });
  }

  async function handleOpenPublicArticle(id: string) {
    if (openingPublicArticleId) {
      return;
    }

    setOpeningPublicArticleId(id);
    setError("");
    try {
      const publicArticle = await loadPublicArticle(id);

      applyPublicArticle(publicArticle, id);
      setSourceSentenceToHighlight("");
      const savedMatch = findSavedArticle(publicArticle.body);
      if (savedMatch) {
        const touchedArticles = touchSavedArticle(savedMatch.id);
        const touchedArticle = touchedArticles.find((item) => item.id === savedMatch.id) ?? savedMatch;
        setSavedArticles(touchedArticles);
        activeSavedArticleIdRef.current = savedMatch.id;
        activeTemporaryUserIdRef.current = null;
        readerViewportAnchorRef.current = touchedArticle.readingProgress ?? null;
        setReaderInitialViewportAnchor(touchedArticle.readingProgress ?? null);
        enterReader("public-article", "saved-entry");
      } else {
        activeSavedArticleIdRef.current = null;
        const userId = account.authenticated ? account.profile?.userId ?? "" : "";
        activeTemporaryUserIdRef.current = userId || null;
        const temporary = userId
          ? writeTemporaryReading(
              userId,
              publicArticle.body,
              publicArticle.importedArticle ?? null,
              null,
              { kind: "public", id: publicArticle.id || id, title: publicArticle.title },
            )
          : null;
        if (temporary) setTemporaryReading(temporary);
        readerViewportAnchorRef.current = null;
        setReaderInitialViewportAnchor(null);
        enterReader("public-article");
      }
    } catch (publicArticleError) {
      publicArticleOriginRef.current = null;
      setError(isOffline
        ? "当前离线，而且这篇公开文章尚未缓存在此设备上。请选择本机保存文章，或联网后再打开。"
        : publicArticleError instanceof Error
          ? publicArticleError.message
          : "公开文章读取失败，请稍后重试。");
    } finally {
      setOpeningPublicArticleId("");
    }
  }

  function handleDeleteSavedArticle(id: string) {
    if (!window.confirm("确定要删除这篇已保存文章吗？")) {
      return;
    }
    setSavedArticles(deleteSavedArticle(id));
  }

  function handleRenameSavedArticle(id: string, title: string) {
    setSavedArticles(renameSavedArticle(id, title));
  }

  const handleImportedArticleChange = useCallback((nextImportedArticle: ImportedArticle) => {
    importedArticleRef.current = nextImportedArticle;
    setImportedArticle(nextImportedArticle);
  }, []);

  function containsSourceSentence(body: string, sourceSentence: string): boolean {
    let normalizedBody = normalizedArticleBodyCacheRef.current.get(body);
    if (normalizedBody === undefined) {
      normalizedBody = normalizeForSourceMatch(body);
      normalizedArticleBodyCacheRef.current.set(body, normalizedBody);
      if (normalizedArticleBodyCacheRef.current.size > MAX_SOURCE_MATCH_CACHE_ENTRIES) {
        const oldest = normalizedArticleBodyCacheRef.current.keys().next().value as string | undefined;
        if (oldest !== undefined) normalizedArticleBodyCacheRef.current.delete(oldest);
      }
    }
    const normalizedSourceSentence = normalizeForSourceMatch(sourceSentence);
    return Boolean(normalizedSourceSentence && normalizedBody.includes(normalizedSourceSentence));
  }

  function findSimilarSourceSentence(body: string, entry: VocabularyEntry): string {
    let index = articleSourceIndexCacheRef.current.get(body);
    if (!index) {
      const tokens = tokenizeArticle(body).flatMap((paragraph) => paragraph.tokens.filter((token) => token.type === "word"));
      index = createSourceSentenceIndex(tokens);
      articleSourceIndexCacheRef.current.set(body, index);
      if (articleSourceIndexCacheRef.current.size > MAX_SOURCE_MATCH_CACHE_ENTRIES) {
        const oldest = articleSourceIndexCacheRef.current.keys().next().value as string | undefined;
        if (oldest !== undefined) articleSourceIndexCacheRef.current.delete(oldest);
      }
    }
    return findBestSourceSentenceMatchInIndex(entry.sourceSentence, entry.word, index)?.sentence ?? "";
  }

  async function findArticleForVocabularyEntry(entry: VocabularyEntry): Promise<SavedArticle | null> {
    const exact = savedArticles.find((savedArticle) =>
      containsSourceSentence(savedArticle.body, entry.sourceSentence),
    );
    if (exact) return exact;

    for (const savedArticle of savedArticles) {
      await yieldToBrowser();
      if (findSimilarSourceSentence(savedArticle.body, entry)) return savedArticle;
    }
    return null;
  }

  function canJumpToVocabularySource(entry: VocabularyEntry): boolean {
    return (
      Boolean(entry.sourceArticle?.kind === "public" && entry.sourceArticle.id) ||
      Boolean(entry.sourceSentence.trim() && initialPublicArticles.length > 0) ||
      containsSourceSentence(article, entry.sourceSentence) ||
      savedArticles.some((savedArticle) => containsSourceSentence(savedArticle.body, entry.sourceSentence))
    );
  }

  async function findPublicArticleForVocabularyEntry(
    entry: VocabularyEntry,
  ): Promise<{ article: PublicArticleDetails; matchedSentence: string } | null> {
    const catalogue = await ensurePublicCatalogue(true).catch(() => catalogueRef.current.articles);
    const candidateIds = entry.sourceArticle?.kind === "public"
      ? [
          entry.sourceArticle.id,
          ...catalogue.map((item) => item.id).filter((id) => id !== entry.sourceArticle?.id),
        ]
      : catalogue.map((item) => item.id);

    for (const id of candidateIds) {
      try {
        const publicArticle = await loadPublicArticle(id);
        await yieldToBrowser();
        const matchedSentence = containsSourceSentence(publicArticle.body, entry.sourceSentence)
          ? entry.sourceSentence
          : findSimilarSourceSentence(publicArticle.body, entry);
        if (matchedSentence) {
          return { article: publicArticle, matchedSentence };
        }
      } catch {
        // A removed or temporarily unavailable recommendation should not block checking the rest.
      }
    }
    return null;
  }

  useEffect(() => {
    const jump = async (event: Event) => {
      const entry = (event as CustomEvent<VocabularyEntry>).detail;
      let ok = false;
      try { ok = await handleJumpToVocabularySource(entry); } finally {
        window.dispatchEvent(new CustomEvent(STUDY_SOURCE_RESULT_EVENT, { detail: ok }));
      }
    };
    window.addEventListener(STUDY_SOURCE_EVENT, jump);
    return () => window.removeEventListener(STUDY_SOURCE_EVENT, jump);
  });

  async function handleJumpToVocabularySource(entry: VocabularyEntry): Promise<boolean> {
    const currentArticleMatchedSentence = containsSourceSentence(article, entry.sourceSentence)
      ? entry.sourceSentence
      : findSimilarSourceSentence(article, entry);
    if (currentArticleMatchedSentence) {
      const activeSavedArticleId = activeSavedArticleIdRef.current;
      if (activeSavedArticleId) {
        setSavedArticles(touchSavedArticle(activeSavedArticleId));
        pendingSourceJumpSavedArticleIdRef.current = activeSavedArticleId;
      }
      setSourceSentenceToHighlight(currentArticleMatchedSentence);
      setSourceWordToHighlight(entry.word);
      setSourceJumpRequestId((requestId) => requestId + 1);
      setReaderSessionId((sessionId) => sessionId + 1);
      setError("");
      enterReader("vocabulary");
      return true;
    }

    const savedArticle = await findArticleForVocabularyEntry(entry);
    if (savedArticle) {
      pushCurrentReaderSession();
      const touchedArticles = touchSavedArticle(savedArticle.id);
      const touchedArticle = touchedArticles.find((item) => item.id === savedArticle.id) ?? savedArticle;
      setSavedArticles(touchedArticles);
      setArticle(touchedArticle.body);
      setImportedArticle(touchedArticle.importedArticle ?? null);
      setPreloadedExplanations([]);
      setPreloadedArticleTranslations([]);
      setActiveArticleSource(undefined);
      setSourceSentenceToHighlight(
        containsSourceSentence(touchedArticle.body, entry.sourceSentence)
          ? entry.sourceSentence
          : findSimilarSourceSentence(touchedArticle.body, entry),
      );
      setSourceWordToHighlight(entry.word);
      setSourceJumpRequestId((requestId) => requestId + 1);
      setReaderSessionId((sessionId) => sessionId + 1);
      setError("");
      activeSavedArticleIdRef.current = touchedArticle.id;
      pendingSourceJumpSavedArticleIdRef.current = touchedArticle.id;
      activeTemporaryUserIdRef.current = null;
      readerViewportAnchorRef.current = touchedArticle.readingProgress ?? null;
      setReaderInitialViewportAnchor(touchedArticle.readingProgress ?? null);
      enterReader("vocabulary");
      return true;
    }

    const publicMatch = await findPublicArticleForVocabularyEntry(entry);
    if (publicMatch) {
      pushCurrentReaderSession();
      const sourceArticle: VocabularySourceArticle = {
        kind: "public",
        id: publicMatch.article.id,
        title: publicMatch.article.title,
      };
      applyPublicArticle(publicMatch.article, sourceArticle.id);
      setSourceSentenceToHighlight(publicMatch.matchedSentence);
      setSourceWordToHighlight(entry.word);
      setSourceJumpRequestId((requestId) => requestId + 1);
      setReaderSessionId((sessionId) => sessionId + 1);
      setError("");
      if (
        entry.sourceArticle?.id !== sourceArticle.id ||
        entry.sourceArticle.title !== sourceArticle.title
      ) {
        updateVocabularyEntry({ ...entry, sourceArticle });
      }
      activeSavedArticleIdRef.current = null;
      readerViewportAnchorRef.current = null;
      setReaderInitialViewportAnchor(null);
      enterReader("vocabulary");
      return true;
    }

    setError("当前文章、本地保存文章和推荐文章里都没有找到这个词条的原句。");
    return false;
  }

  if (cetEntry) return <CetReader entry={cetEntry} onOpen={setCetEntry} onBack={() => { pendingHomeScrollRef.current = cetHomeScrollRef.current; setHomeDemoCompleted(true); setCetEntry(null); }} savedArticles={savedArticles} onArticleSaved={() => setSavedArticles(getSavedArticles())} onRenameSavedArticle={handleRenameSavedArticle} onDeleteSavedArticle={handleDeleteSavedArticle} onOpenSavedArticle={item => { setCetEntry(null); handleOpenSavedArticleFromReader(item); }} onOpenImportedArticle={async (...args) => { const result = await handleOpenImportedArticleFromReader(...args); if(result) setCetEntry(null); return result; }} />;

  if (reading && importedArticle?.book) {
    return <BookReader key={readerSessionId} book={importedArticle} owner={continuityOwner}
      articleId={activeSavedArticleIdRef.current} initialAnchor={readerInitialViewportAnchor}
      onBack={handleReaderBack} onPosition={anchor => { readerViewportAnchorRef.current = anchor; }} />;
  }

  if (reading) {
    return (
      <ReaderView
        key={readerSessionId}
        onRecoveryBack={handleReaderRecoveryBack}
        onSelectCet={entry => { flushReadingProgress(); leaveReaderToHome(); cetHomeScrollRef.current=0; setCetEntry(entry); }}
        article={article}
        importedArticle={importedArticle}
        preloadedExplanations={preloadedExplanations}
        preloadedArticleTranslations={preloadedArticleTranslations}
        articleSource={activeArticleSource}
        sourceSentenceToHighlight={sourceSentenceToHighlight}
        sourceWordToHighlight={sourceWordToHighlight}
        sourceJumpRequestId={sourceJumpRequestId}
        articleImagesLocalizing={articleImagesLocalizing}
        articleImageStatus={articleImageStatus}
        confirmUnsavedExit={readerOriginRef.current?.kind === "pasted-text" || readerOriginRef.current?.kind === "url-import"}
        desktopViewportInsetLeft={132}
        initialViewportAnchor={readerInitialViewportAnchor}
        onViewportAnchorChange={handleReaderViewportAnchorChange}
        onViewportCaptureChange={handleReaderViewportCaptureChange}
        onSourceJumpAligned={() => {
          const savedArticleId = pendingSourceJumpSavedArticleIdRef.current ?? activeSavedArticleIdRef.current;
          pendingSourceJumpSavedArticleIdRef.current = null;
          if (!savedArticleId) return;
          forceProgressSaveForArticleRef.current = savedArticleId;
        }}
        savedArticles={savedArticles}
        onOpenSavedArticle={handleOpenSavedArticleFromReader}
        onRenameSavedArticle={handleRenameSavedArticle}
        onDeleteSavedArticle={handleDeleteSavedArticle}
        onOpenImportedArticle={handleOpenImportedArticleFromReader}
        onImportedArticleChange={handleImportedArticleChange}
        onJumpToVocabularySourceOutsideArticle={handleJumpToVocabularySource}
        canJumpToVocabularySourceOutsideArticle={canJumpToVocabularySource}
        onArticleChange={(nextArticle, nextImportedArticle) => {
          setArticle(nextArticle);
          setImportedArticle(nextImportedArticle);
          if (activeTemporaryUserIdRef.current) {
            setTemporaryReading(writeTemporaryReading(
              activeTemporaryUserIdRef.current,
              nextArticle,
              nextImportedArticle,
              readerViewportAnchorRef.current,
            ));
          }
          setPreloadedExplanations([]);
          setPreloadedArticleTranslations([]);
          setActiveArticleSource(undefined);
          setSourceSentenceToHighlight("");
        }}
        onBack={handleReaderBack}
        backLabel="返回英语阅读"
        onSpace={()=>spaceRouter.push("/")}
        onArticleSaved={(savedArticle) => {
          let nextArticles = getSavedArticles();
          if (savedArticle) {
            activeSavedArticleIdRef.current = savedArticle.id;
            readingProgressModeRef.current = "saved-entry";
            const report = readerViewportCaptureRef.current?.();
            if (report) nextArticles = saveArticleReadingProgress(savedArticle.id, report.anchor);
          }
          setSavedArticles(nextArticles);
          if (savedArticle && activeTemporaryUserIdRef.current) {
            clearTemporaryReading(activeTemporaryUserIdRef.current);
            activeTemporaryUserIdRef.current = null;
            setTemporaryReading(null);
          }
        }}
      />
    );
  }

  if (homeVariant === "book") {
    return (
      <HomeRedesign
        onImportDocument={handleImportDocument}
        onOpenCet={entry => { homeReturnPositionedRef.current = false; cetHomeScrollRef.current = window.scrollY; setCetEntry(entry); }}
        forceGuestPreview={forceGuestPreview}
        forceMemberPreview={forceMemberPreview}
        skipMemberOpening={homeDemoCompleted || skipOpening}
        article={article}
        articleUrl={articleUrl}
        error={error}
        urlError={urlError}
        importingUrl={importingUrl}
        openingPublicArticleId={openingPublicArticleId}
        publicArticles={initialPublicArticles}
        catalogueStatus={catalogueStatus}
        catalogueCounts={catalogueStatus === "ready" ? undefined : initialCatalogueCounts}
        onRequestCatalogue={requestPublicCatalogue}
        homepageCuration={homepageCuration}
        savedArticles={savedArticles}
        temporaryReading={temporaryReading}
        onArticleChange={(value) => {
          setArticle(value);
          setImportedArticle(null);
          setActiveArticleSource(undefined);
          setSourceSentenceToHighlight("");
          if (error) setError("");
        }}
        onArticleUrlChange={(value) => {
          setArticleUrl(value);
          if (urlError) setUrlError("");
        }}
        onStartReading={handleStartReading}
        onImportUrl={handleImportUrl}
        onOpenDemoArticle={handleOpenDemoArticle}
        onOpenSavedArticle={handleOpenSavedArticle}
        onOpenTemporaryReading={handleOpenTemporaryReading}
        onOpenPublicArticle={handleOpenPublicArticle}
        onCapturePublicArticleOrigin={capturePublicArticleOrigin}
        restorePublicArticleOrigin={pendingPublicReturn}
        onPublicArticleOriginRestored={finishPublicArticleReturn}
        onPrefetchPublicArticle={handlePrefetchPublicArticle}
        onDeleteSavedArticle={handleDeleteSavedArticle}
        onRenameSavedArticle={handleRenameSavedArticle}
        onJumpToVocabularySource={handleJumpToVocabularySource}
        canJumpToVocabularySource={canJumpToVocabularySource}
      />
    );
  }

  return (
    <ArticleInput
      article={article}
      articleUrl={articleUrl}
      error={error}
      urlError={urlError}
      ocrError={ocrError}
      importingUrl={importingUrl}
      ocrLoading={ocrLoading}
      openingPublicArticleId={openingPublicArticleId}
      homeDemoCompleted={homeDemoCompleted}
      initialPublicArticles={initialPublicArticles}
      savedArticles={savedArticles}
      onArticleChange={(value) => {
        setArticle(value);
        setImportedArticle(null);
        setActiveArticleSource(undefined);
        setSourceSentenceToHighlight("");
        if (error) {
          setError("");
        }
      }}
      onArticleUrlChange={(value) => {
        setArticleUrl(value);
        if (urlError) {
          setUrlError("");
        }
      }}
      onStartReading={handleStartReading}
      onImportUrl={handleImportUrl}
      onOcrImage={handleOcrImage}
      onOpenSavedArticle={handleOpenSavedArticle}
      onOpenPublicArticle={handleOpenPublicArticle}
      onPrefetchPublicArticle={handlePrefetchPublicArticle}
      onDeleteSavedArticle={handleDeleteSavedArticle}
      onJumpToVocabularySource={handleJumpToVocabularySource}
      canJumpToVocabularySource={canJumpToVocabularySource}
    />
  );
}
