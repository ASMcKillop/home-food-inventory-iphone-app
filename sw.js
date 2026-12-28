// Network first so updates arrive on reopen; the cache is only for offline use.
const CACHE = 'pantry-v1';
const FILES = ['./', 'index.html', 'app.js', 'logic.js', 'store.js', 'config.js', 'style.css', 'manifest.webmanifest', 'vendor/zxing.min.js', 'vendor/supabase.js', 'icons/icon-180.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
