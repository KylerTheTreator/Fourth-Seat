/*
 * Offline-first service worker. scripts/sw-plugin.mjs fills in the two constants at build time and writes dist/sw.js.
 * Everything is precached except the music, which is kept from its first use on; an update waits until the player accepts it (see register.ts).
 */
const VERSION = '__VERSION__';
const FILES = __PRECACHE__;

const scope = self.registration.scope;
// GitHub Pages sites of one user share an origin, so cache names carry the scope.
const PREFIX = `amj:${scope}:`;
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await fetch(new Request(scope, { cache: 'reload' }));
      if (!shell.ok) throw new Error('No page');
      const html = await shell.clone().text();
      // A CDN can still serve the previous page (and a captive portal some other one): fail, and the browser
      // tries again later.
      const assets = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((match) => match[1]);
      if (!assets.length || !assets.every((file) => FILES.includes(file))) {
        throw new Error('Page and files are from different versions');
      }
      const cache = await caches.open(CACHE);
      const rest = FILES.filter((file) => file !== './');
      await cache.addAll(rest.map((file) => new Request(new URL(file, scope), { cache: 'reload' })));
      await cache.put(scope, shell);
    })(),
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
    caches.open(CACHE).then(async (cache) => {
      const kept = await cache.match(isShell ? scope : request, { ignoreVary: true });
      if (kept) return kept;
      const response = await fetch(request);
      if (response.status === 200 && /^assets\/music-[^/]+\.mp3$/.test(path)) {
        event.waitUntil(cache.put(request, response.clone()).catch(() => undefined));
      }
      return response;
    }),
  );
});
