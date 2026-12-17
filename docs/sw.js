'use strict';
const cachePrefix = 'prepos-shell-' + new URL(self.registration.scope).pathname + '-';
const cacheName = cachePrefix + '043b01e77a33';
const files = [
  'index.html',
  'manifest.webmanifest',
  'styles.css',
  'icon.svg',
  'app.js',
  'assets/prepos-192.png',
  'assets/prepos-512.png',
  'assets/camp.svg',
  'assets/cafe.svg',
  'assets/alpine.svg',
  'src/icons.js',
  'src/exercises.js',
  'src/bank.js',
  'src/bank-editor.js',
  'src/domain.js',
  'src/storage.js',
  'src/plan.js',
  'src/writing.js',
  'src/speaking.js',
  'src/tracking.js',
  'src/resources.js',
  'src/exports.js',
  'src/settings.js',
];
const cacheURLs = new Set(files.map((f) => new URL(f, self.registration.scope).href));
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (
          (key.startsWith(cachePrefix) ||
            (new URL(self.registration.scope).pathname === '/' &&
              ['prepos-shell-old', 'prepos-shell-v1.0.1'].includes(key))) &&
          key !== cacheName
        )
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  url.search = '';
  url.hash = '';
  if (url.href === self.registration.scope) url.pathname += 'index.html';
  if (!cacheURLs.has(url.href)) return;
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) || fetch(request)),
  );
});
