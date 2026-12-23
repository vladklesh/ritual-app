// Оффлайн-кэш: приложение открывается без интернета.
const CACHE = "ritual-v127";
const FILES = ["./", "./index.html", "./app.js?v=127", "./training.js?v=127", "./plan.js?v=127", "./pomo.js?v=127", "./work.js?v=127", "./sync.js?v=127", "./debts.js?v=127", "./spheres.js?v=127", "./tasks.js?v=127", "./stats.js?v=127", "./discover.js?v=127", "./nicotine.js?v=127", "./main.js?v=127", "./manifest.json", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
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
