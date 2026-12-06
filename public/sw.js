// Private pages and API data must be authorized on every navigation.
const CACHE_VERSION = "context-reader-v6-private";
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => k.startsWith("context-reader-v") && k !== CACHE_VERSION).map(k => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && url.origin === self.location.origin && url.pathname.startsWith("/_next/static/")) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      const cached = await cache.match(e.request);
      if (cached) return cached;
      const response = await fetch(e.request);
      if (response.ok) await cache.put(e.request,response.clone()).catch(()=>{});
      return response;
    })());
  }
});

// Only this empty study document can be saved. Real navigations and all API responses stay online.
const STUDY_SHELL = "/study/offline-shell";
self.addEventListener("message", e => {
  if(e.data?.type!=="prepare-offline-study")return;
  e.waitUntil((async()=>{
    const response=await fetch(STUDY_SHELL,{cache:"reload",redirect:"error",credentials:"same-origin"});
    if(!response.ok||!response.headers.get("content-type")?.includes("text/html"))return;
    const html=await response.clone().text();
    if(!html.includes('data-offline-study-shell="1"'))return;
    const files=new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(m=>m[1]));
    for(const item of (Array.isArray(e.data.assets)?e.data.assets:[]).slice(0,180)){
      const url=new URL(item,self.location.origin);
      if(url.origin===self.location.origin&&url.pathname.startsWith("/_next/static/"))files.add(url.pathname+url.search);
    }
    const cache=await caches.open(CACHE_VERSION);
    await Promise.all([...files].map(async file=>{if(!await cache.match(file))await cache.add(file);}));
    await cache.put(STUDY_SHELL,response);
  })().catch(()=>{}));
});
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(e.request.mode!=="navigate"||url.origin!==self.location.origin||url.pathname!=="/study")return;
  e.respondWith(fetch(e.request).catch(async()=>{
    const shell=await (await caches.open(CACHE_VERSION)).match(STUDY_SHELL);
    if(!shell)throw new Error("Offline study has not been prepared on this device");
    // Use the requested /study URL when bootstrapping the neutral offline document.
    return new Response(shell.body,{status:200,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
  }));
});
