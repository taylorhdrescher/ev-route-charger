const CACHE = "evrc-v6";
const SCOPE = new URL("./", self.location.href);
const appUrl = (path) => new URL(path, SCOPE).href;
const APP_SHELL = [
  appUrl("./"),
  appUrl("index.html"),
  appUrl("offline.html"),
  appUrl("manifest.webmanifest"),
  appUrl("icons/icon.svg"),
];
const ASSETS_PATH = new URL("assets/", SCOPE).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(appUrl("index.html"), copy)));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(appUrl("index.html"))
            .then((cached) => cached || caches.match(appUrl("offline.html")))
            .then((cached) => cached || caches.match(appUrl("./")))
        )
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith(ASSETS_PATH) ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".svg");

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fresh = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
            }
            return response;
          })
          .catch(() => null);

        return cached || fresh.then((response) => response || Response.error());
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;

      return fetch(request)
        .then((response) => {
          if (!response || !response.ok || response.type === "opaque") return response;
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
          return response;
        })
        .catch(() => caches.match(appUrl("offline.html")));
    })
  );
});
