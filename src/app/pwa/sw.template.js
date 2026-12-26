/*
 * Offline-first service worker. scripts/sw-plugin.mjs fills in the two constants at build time and writes dist/sw.js.
 * Everything is precached; an update waits until the player accepts it (see register.ts).
 */
const VERSION = '__VERSION__';
const FILES = __PRECACHE__;

const scope = self.registration.scope;
// GitHub Pages sites of one user share an origin, so cache names carry the scope.
const PREFIX = `amj:${scope}:`;
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(new URL(file, scope), { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const path = request.url.slice(scope.length).split(/[?#]/)[0];
  // Routes are hashes, so the only page is the shell itself.
  const isShell = request.mode === 'navigate' && (path === '' || path === 'index.html');
  event.respondWith(
    caches
      .open(CACHE)
      .then(async (cache) => (await cache.match(isShell ? scope : request, { ignoreVary: true })) ?? fetch(request)),
  );
});
