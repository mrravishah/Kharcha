/* Kharcha service worker: versioned offline cache without mid-session asset mismatch. */
const V = 'kharcha-1.3-d8';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './merchant-routes.js',
  './card-kb.js',
  './module-cards.js',
  './module-close.js',
  './module-budget.js'
];
const PDF = 'kharcha-pdf-v1'; // on-demand PDF reader cache, kept across releases

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(ASSETS)));
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== V && k !== PDF).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return; // never intercept Apps Script sync
  if (u.pathname.indexOf('/vendor/') >= 0) {
    e.respondWith(caches.open(PDF).then(c => c.match(r).then(hit => hit || fetch(r).then(res => { if (res && res.ok && res.type === 'basic') c.put(r, res.clone()); return res; }))));
    return;
  }
  e.respondWith(
    caches.open(V).then(c =>
      c.match(r, { ignoreSearch: true }).then(hit => {
        if (hit) return hit;
        return fetch(r).then(res => {
          // Only cache uncached same-origin fallback assets; never overwrite precached app shell mid-release
          if (res && res.ok && res.type === 'basic') c.put(r, res.clone());
          return res;
        });
      })
    )
  );
});
