/* Command Dashboard — Service Worker
 *
 * Strategy:
 *   - Install: precache the app shell (root + offline fallback)
 *   - Fetch (navigation): network-first, fall back to cache, fall back to offline page
 *   - Fetch (static assets): stale-while-revalidate so the app loads instantly
 *     even when the network is sluggish
 *   - Fetch (API): network-only — we never want to serve stale trading data
 *
 * The dashboard content (live prices, signals) is dynamic and must NOT be cached.
 * Only the static shell and the user's last-viewed page are cached.
 */

const VERSION = "v1.0.0";
const SHELL_CACHE = `cmd-shell-${VERSION}`;
const PAGES_CACHE = `cmd-pages-${VERSION}`;
const STATIC_CACHE = `cmd-static-${VERSION}`;

const APP_SHELL = ["/", "/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => ![SHELL_CACHE, PAGES_CACHE, STATIC_CACHE].includes(k))
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // API requests — always go to network, no caching
  if (url.pathname.startsWith("/api/")) return;

  // Same-origin static assets — stale-while-revalidate
  if (url.origin === self.location.origin && /\.(js|css|woff2?|png|svg|ico|webp|avif)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req, STATIC_CACHE));
    return;
  }

  // Same-origin navigations — network-first, fall back to cache, then offline page
  if (req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html")) {
    event.respondWith(networkFirst(req, PAGES_CACHE));
    return;
  }

  // Everything else — try cache, then network
  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).catch(() => cached))
  );
});

async function networkFirst(req, cacheName) {
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(req, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await caches.match(req);
    if (cached) return cached;
    return caches.match("/offline");
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const fetchPromise = fetch(req)
    .then((fresh) => {
      if (fresh && fresh.status === 200) cache.put(req, fresh.clone());
      return fresh;
    })
    .catch(() => cached);
  return cached || fetchPromise;
}

// Allow the page to trigger an immediate update
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
