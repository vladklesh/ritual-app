// Оффлайн-кэш: приложение открывается без интернета.
const CACHE = "ritual-v134";
const FILES = ["./", "./index.html", "./app.js?v=134", "./training.js?v=134", "./plan.js?v=134", "./pomo.js?v=134", "./work.js?v=134", "./sync.js?v=134", "./debts.js?v=134", "./spheres.js?v=134", "./tasks.js?v=134", "./stats.js?v=134", "./discover.js?v=134", "./nicotine.js?v=134", "./main.js?v=134", "./manifest.json", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(e.request, {cache:"no-store"});
      if (response.ok) await cache.put(e.request, response.clone());
      return response;
    } catch (err) {
      const cached = await caches.match(e.request);
      if (cached) return cached;
      throw err;
    }
  })());
});
