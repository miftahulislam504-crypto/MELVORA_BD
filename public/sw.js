/*
 * MELVORA BD service worker.
 *
 * What it does: keeps the logo, icons and the built script/style files so the installed app opens fast, and shows a plain
 * "you are offline" page when there is no network.
 * What it deliberately does NOT do: it never stores pages, prices, stock, the cart, checkout, the account or /admin and
 * /api answers. Every page and every API call always goes to the network, so a price or stock change shows at once.
 * Change VERSION to throw away everything stored by an older worker.
 */
const VERSION = "v1";
const CACHE = "melvora-static-" + VERSION;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/brand/logo.svg", "/icons/icon-192.png"];
const MAX_ENTRIES = 120;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("melvora-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/** Files whose address changes when their content changes, or that never change: safe to keep and reuse. */
function isStaticAsset(pathname) {
  return pathname.startsWith("/_next/static/") || pathname.startsWith("/icons/") || pathname.startsWith("/brand/");
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    // Pages always come from the network; only when it is unreachable do we show the offline page.
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL).then((hit) => hit || Response.error())));
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok && response.type === "basic") {
          await cache.put(request, response.clone());
          await trim(cache);
        }
        return response;
      }),
    );
  }
  // Everything else (API, admin, cart, images from the supplier or Supabase) is not touched.
});
