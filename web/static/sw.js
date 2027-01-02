// Keeps the app itself on the phone, so it opens without a connection. Workouts are kept by the app, not here.
// The server fills in the version and the list of files.
const CACHE = 'fitplate-__VERSION__';
const FILES = __FILES__;
// Exercise pictures are kept on their own as they are used, so a new version of the app doesn't fetch them again.
const KEPT = 'pictures', PICTURES = __PICTURES__;
// Your own pictures of meals, and the drawings made from them. A new one has a new address. The app takes away the ones nobody needs, and all of them when you sign out: web/app/src/core/mine.ts.
const MINE = 'mine', OWN = /^\/v1\/(meals\/logs|kitchen\/meals)\/[^/]+\/(photo|drawing)$/;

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
  if (event.request.method === 'GET' && url.origin === location.origin && OWN.test(url.pathname) && url.searchParams.get('v')) return event.respondWith(own(event.request.url, url.searchParams.get('v')));
  const file = event.request.mode === 'navigate' && url.pathname === '/' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(file)) return; // the rest of the API always goes to the network
  event.respondWith((async () => await (await caches.open(CACHE)).match(file) || fetch(event.request))());
});

async function picture(request) {
  const kept = await caches.open(KEPT), found = await kept.match(request);
  if (found) return found;
  const answer = await fetch(request);
  if (answer.ok) await kept.put(request, answer.clone()).catch(() => {}); // a full phone still shows it this once
  return answer;
}

async function own(address, version) {
  const mine = await caches.open(MINE), found = await mine.match(address);
  if (found) return found;
  const answer = await fetch(address, { cache: 'no-store' }); // kept here only, where the app can take it away
  if (!answer.ok || answer.headers.get('ETag') !== `"${version}"`) return answer;
  const picture = new Response(await answer.blob(), { headers: { 'Content-Type': answer.headers.get('Content-Type'), 'Cache-Control': 'private, max-age=31536000, immutable' } }); // so a page that has it doesn't ask again
  await mine.put(address, picture.clone()).catch(() => {});
  return picture;
}

// A reminder arrives empty, so nothing about you goes through anyone else's servers. Its words come straight from ours.
self.addEventListener('push', event => event.waitUntil(notify()));
async function notify() {
  let notices = [];
  try {
    const answer = await fetch('/v1/me/reminders/now', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    if (answer.ok) ({ notices } = await answer.json());
  } catch { /* no connection after all */ }
  // A phone has to show something for every message, or the browser stops passing them on.
  if (!notices.length) notices = [{ kind: 'reminder', title: 'A reminder from FitPlate', body: 'Your workouts and meals are in the app.' }];
  for (const { kind, title, body } of notices) await self.registration.showNotification(title, { body, icon: '/icons/logo-192.png', tag: kind, renotify: true });
}
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    return open ? open.focus() : self.clients.openWindow('/');
  })());
});
