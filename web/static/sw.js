// Keeps the app itself on the phone, so it opens without a connection. Workouts are kept by the app, not here.
// The server fills in the version and the list of files.
const CACHE = 'fitplate-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })));
    await self.skipWaiting(); // safe: an open page has already loaded all of its code
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('fitplate-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const file = event.request.mode === 'navigate' && url.pathname === '/' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(file)) return; // the API always goes to the network
  event.respondWith((async () => await (await caches.open(CACHE)).match(file) || fetch(event.request))());
});
