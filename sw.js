// Funciona sem internet. Responde do cache na hora e atualiza em segundo plano:
// depois de publicar uma versão nova, ela aparece na segunda vez que o app é aberto.
const CACHE = 'pr4pdf-v1';
const JSPDF = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
const SHELL = [
  './', './styles.css', './manifest.json',
  './js/app.js', './js/config.js', './js/db.js', './js/store.js', './js/images.js', './js/ui.js',
  './js/editor.js', './js/pages.js', './js/camera.js', './js/exporter.js', './js/library.js',
  './js/processing/worker.js', './js/processing/tasks.js', './js/processing/geometry.js',
  './js/processing/filters.js', './js/processing/detect.js',
  './assets/fonts/roboto-condensed.woff2', './assets/icons/logo.svg', './assets/icons/icon.svg', './assets/icons/icon-192.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    // jsPDF para gerar PDF offline: CDN, ou a cópia local se ela falhar.
    await cache.add(new Request(JSPDF, { mode: 'cors' })).catch(() => cache.add('./vendor/jspdf.umd.min.js')).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('pr4pdf-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.url === JSPDF) { // versão fixa: nunca muda
    e.respondWith(caches.match(request.url).then((hit) => hit || fetch(request)));
    return;
  }
  if (url.origin !== location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? './' : request;
    const hit = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' })).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(cache.put(key, copy)); }
      return res;
    });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  })());
});
