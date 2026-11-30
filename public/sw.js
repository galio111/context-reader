const CACHE_VERSION = "context-reader-v5";
const APP_SHELL = ["/", "/offline.html", "/manifest.webmanifest", "/icon.svg"];
const PUBLIC_ARTICLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PUBLIC_ARTICLE_ENTRIES = 50;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then(async (cache) => {
        await cache.addAll(APP_SHELL);
        const home = await cache.match("/");
        if (home) {
          const headers = new Headers(home.headers);
          headers.set("X-SW-Cached-At", String(Date.now()));
          await cache.put("/", new Response(home.body, { status: home.status, statusText: home.statusText, headers }));
        }
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("context-reader-v") && key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, event) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request);
    if (response.ok) {
      const headers = new Headers(response.headers);
      headers.set("X-SW-Cached-At", String(Date.now()));
      const cachedResponse = new Response(response.clone().body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
      // Stream the response immediately. Cache.put consumes the entire body;
      // awaiting it here delays HTML parsing and all dependent script requests.
      event.waitUntil((async () => {
        try {
          await cache.put(request, cachedResponse);
          const articleRequests = (await cache.keys()).filter((item) => new URL(item.url).pathname.startsWith("/api/public-articles"));
          await Promise.all(articleRequests.slice(0, Math.max(0, articleRequests.length - MAX_PUBLIC_ARTICLE_ENTRIES)).map((item) => cache.delete(item)));
        } catch { /* Cache failure must not replace a successful live response. */ }
      })());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    const cachedAt = Number(cached?.headers.get("X-SW-Cached-At") ?? 0);
    if (cached && cachedAt > 0 && Date.now() - cachedAt <= PUBLIC_ARTICLE_TTL_MS) {
      return cached;
    }
    if (cached) {
      await cache.delete(request);
    }
    throw new Error("network unavailable");
  }
}

async function cachedPublicCatalogue(request) {
  const cache = await caches.open(CACHE_VERSION);
  // One versioned metadata entry. Retire only obsolete catalogue copies after
  // a successful replacement; preserve article/offline and user-owned stores.
  const cacheKey = new URL("/api/public-articles?format=metadata-v2", self.location.origin).href;
  const cached = await cache.match(cacheKey);
  const cachedAt = Number(cached?.headers.get("X-SW-Cached-At") ?? 0);
  if (cached && cachedAt > 0 && Date.now() - cachedAt < 60_000) return cached;

  const headers = new Headers(request.headers);
  const etag = cached?.headers.get("ETag");
  if (etag) headers.set("If-None-Match", etag);
  try {
    const response = await fetch(new Request(request, { headers }));
    if (response.status === 304 && cached) {
      const refreshedHeaders = new Headers(cached.headers);
      refreshedHeaders.set("X-SW-Cached-At", String(Date.now()));
      try {
        await cache.put(cacheKey, new Response(cached.clone().body, {
          status: cached.status, statusText: cached.statusText, headers: refreshedHeaders,
        }));
      } catch {}
      return cached;
    }
    if (response.ok) {
      const storedHeaders = new Headers(response.headers);
      storedHeaders.set("X-SW-Cached-At", String(Date.now()));
      try {
        await cache.put(cacheKey, new Response(response.clone().body, {
          status: response.status, statusText: response.statusText, headers: storedHeaders,
        }));
        const obsolete = (await cache.keys()).filter(item => new URL(item.url).pathname === "/api/public-articles" && item.url !== cacheKey);
        await Promise.all(obsolete.map(item => cache.delete(item)));
      } catch {}
    }
    if (!response.ok && cached && cachedAt > 0 && Date.now() - cachedAt <= PUBLIC_ARTICLE_TTL_MS) return cached;
    return response;
  } catch {
    if (cached && cachedAt > 0 && Date.now() - cachedAt <= PUBLIC_ARTICLE_TTL_MS) return cached;
    throw new Error("network unavailable");
  }
}

async function cacheFirst(request, event) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil((async () => {
      try {
        const cache = await caches.open(CACHE_VERSION);
        await cache.put(request, copy);
        const scripts = (await cache.keys()).filter(item => new URL(item.url).pathname.startsWith("/_next/static/"));
        await Promise.all(scripts.slice(0, Math.max(0, scripts.length - 120)).map(item => cache.delete(item)));
      } catch { /* Static assets remain usable if storage is full. */ }
    })());
  }
  return response;
}

// Only the public root shell can fall back early. Account/Admin responses are
// always live, and public catalogue revalidation runs independently in HomeClient.
async function publicHomeNavigation(request, event) {
  const live = networkFirst(request, event);
  event.waitUntil(live.then(() => undefined, () => undefined));
  const cache = await caches.open(CACHE_VERSION);
  const url = new URL(request.url);
  const diagnosticOnly = [...url.searchParams.keys()].every(key => key === "cr-perf");
  const cached = await cache.match(request) || (diagnosticOnly ? await cache.match("/") : undefined);
  const cachedAt = Number(cached?.headers.get("X-SW-Cached-At") ?? 0);
  if (!cached || !cachedAt || Date.now() - cachedAt > PUBLIC_ARTICLE_TTL_MS) return live;
  let timer;
  try {
    return await Promise.race([
      live.catch(() => cached),
      new Promise(resolve => { timer = setTimeout(() => resolve(cached), 600); }),
    ]);
  } finally { clearTimeout(timer); }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) {
    return;
  }

  // Private tasks and login responses are always served by the network.
  if (/^\/(?:api\/)?todo(?:\/|$)/.test(url.pathname) || /^\/(?:api\/)?research(?:\/|$)/.test(url.pathname)) return;

  if (url.pathname === "/api/public-articles") {
    event.respondWith(cachedPublicCatalogue(request));
    return;
  }

  if (url.pathname.startsWith("/api/public-articles/")) {
    event.respondWith(networkFirst(request, event));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/manifest.webmanifest" || url.pathname === "/icon.svg") {
    event.respondWith(cacheFirst(request, event));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (url.pathname === "/" ? publicHomeNavigation(request, event) : networkFirst(request, event)).catch(async () => {
        return (await caches.match("/")) || caches.match("/offline.html");
      }),
    );
  }
});
