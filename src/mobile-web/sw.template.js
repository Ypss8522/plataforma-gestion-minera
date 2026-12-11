const prefix = 'minera-trabajador-';
const version = '__VERSION__';
const cacheName = prefix + version;
const resources = new Set(__URLS__);
const shell = '/v-' + version + '/index.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...resources])));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'ACTUALIZAR') event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.search || request.headers.has('Authorization')) return;
  const path = request.mode === 'navigate' && ['/', '/index.html'].includes(url.pathname)
    ? shell : url.pathname;
  if (!resources.has(path)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    (await cache.match(path)) || fetch(path, { cache: 'no-store' })
  ));
});
