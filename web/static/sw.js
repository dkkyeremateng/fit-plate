// Keeps the app itself on the phone, so it opens without a connection. Workouts are kept by the app, not here.
// The server fills in the version and the list of files.
const CACHE = 'fitplate-__VERSION__';
const FILES = __FILES__;
// Exercise pictures are kept on their own as they are used, so a new version of the app doesn't fetch them again.
const KEPT = 'pictures', PICTURES = __PICTURES__;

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
    const kept = await caches.open(KEPT);
    for (const old of await kept.keys()) if (!PICTURES.includes(new URL(old.url).pathname)) await kept.delete(old);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === location.origin && PICTURES.includes(url.pathname)) return event.respondWith(picture(event.request));
  const file = event.request.mode === 'navigate' && url.pathname === '/' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(file)) return; // the API always goes to the network
  event.respondWith((async () => await (await caches.open(CACHE)).match(file) || fetch(event.request))());
});

async function picture(request) {
  const kept = await caches.open(KEPT), found = await kept.match(request);
  if (found) return found;
  const answer = await fetch(request);
  if (answer.ok) await kept.put(request, answer.clone()).catch(() => {}); // a full phone still shows it this once
  return answer;
}

// A reminder arrives empty, so its words are here and nothing about you went through anyone else's servers.
self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification("It's a workout day", { body: "Your next workout is ready when you are.", icon: '/icons/icon-192.png', tag: 'workout-day', renotify: true }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    return open ? open.focus() : self.clients.openWindow('/');
  })());
});
