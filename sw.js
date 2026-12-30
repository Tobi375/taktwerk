// Taktwerk service worker.
// All apps on tobi375.github.io share one origin and one Cache Storage, so every cache name here starts with
// "taktwerk-" and only those are ever deleted. Tagwerk's caches ("tagwerk-…") are never touched.
const VERSION = "taktwerk-v2";
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(undefined), ms))]); // schwaches Netz blockiert nichts
const CORE_CACHE = VERSION;
const FONT_CACHE = "taktwerk-fonts-v1";
const KEEP = [CORE_CACHE, FONT_CACHE];
const CORE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./apple-touch-icon.png",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CORE_CACHE)
      .then((cache) => cache.addAll(CORE.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("taktwerk-") && !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Answer from the cache at once and refresh the copy in the background (stale-while-revalidate).
function fromCacheThenUpdate(event, cacheName, request, cacheKey) {
  const key = cacheKey || request;
  const update = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(cacheName).then((c) => c.put(key, copy));
      }
      return res;
    })
    .catch(() => null);
  return caches.open(cacheName).then((c) => c.match(key)).then((hit) => {
    if (hit) { event.waitUntil(update); return hit; }
    return update.then((res) => res || new Response("Offline und noch nicht im Speicher.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Google Fonts: cache at runtime so the type also works offline after the first start.
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(withTimeout(fromCacheThenUpdate(event, FONT_CACHE, req), 2500).then((r) => r || Response.error()));
    return;
  }

  // Only this app's own files; other apps on the same domain are left alone.
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  // Page loads (also with #taktstrich etc.) always get the cached app shell.
  if (req.mode === "navigate") {
    event.respondWith(fromCacheThenUpdate(event, CORE_CACHE, new Request("./index.html", { cache: "no-cache" }), "./index.html"));
    return;
  }
  event.respondWith(fromCacheThenUpdate(event, CORE_CACHE, req));
});
