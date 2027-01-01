// Оффлайн-кэш: приложение открывается без интернета.
const CACHE = "ritual-v140";
const FILES = ["./", "./index.html", "./app.js?v=140", "./training.js?v=140", "./plan.js?v=140", "./pomo.js?v=140", "./work.js?v=140", "./sync.js?v=140", "./debts.js?v=140", "./spheres.js?v=140", "./tasks.js?v=140", "./stats.js?v=140", "./discover.js?v=140", "./nicotine.js?v=140", "./streaks.js?v=140", "./reminder.js?v=140", "./main.js?v=140", "./manifest.json", "./icon-192.png", "./icon-512.png", "./apple-touch-icon.png"];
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
