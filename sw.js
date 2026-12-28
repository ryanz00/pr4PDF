// Funciona sem internet. Responde do cache na hora e atualiza em segundo plano:
// depois de publicar uma versão nova, ela aparece na segunda vez que o app é aberto.
const CACHE = 'pr4pdf-v2';
const SHELL = [
  './', './styles.css', './manifest.json',
  './js/app.js', './js/config.js', './js/db.js', './js/store.js', './js/images.js', './js/ui.js',
  './js/editor.js', './js/pages.js', './js/camera.js', './js/exporter.js', './js/library.js',
  './js/guard.js', './js/validate.js',
  './js/processing/worker.js', './js/processing/tasks.js', './js/processing/geometry.js',
  './js/processing/filters.js', './js/processing/detect.js', './vendor/jspdf.umd.min.js',
  './assets/fonts/roboto-condensed.woff2', './assets/icons/logo.svg', './assets/icons/icon.svg', './assets/icons/icon-192.png',
];

// SEGURANÇA (envenenamento de cache): só os arquivos desta lista entram no cache, cada um
// no próprio endereço. Antes, abrir ./manifest.json pelo navegador gravava aquele conteúdo
// no lugar da página inicial, e o app deixava de abrir na visita seguinte.
const HOME = new URL('./', self.registration.scope).href;
const ALLOWED = new Set(SHELL.map((path) => new URL(path, self.registration.scope).href));

/** Endereço no cache para este pedido, ou null se não for um arquivo do app. */
function cacheKey(request) {
  const url = new URL(request.url);
  url.search = ''; url.hash = ''; // parâmetros não criam cópias extras
  if (url.href === `${HOME}index.html`) return HOME;
  return ALLOWED.has(url.href) ? url.href : null;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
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
  const key = cacheKey(request);
  if (!key) return; // fora da lista: segue direto para a rede, sem passar pelo cache

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    const fresh = fetch(key, { cache: 'no-cache' }).then((res) => {
      if (res.ok && res.type === 'basic' && !res.redirected) e.waitUntil(cache.put(key, res.clone()));
      return res;
    });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  })());
});
