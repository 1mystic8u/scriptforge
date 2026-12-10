/**
 * ScriptForge service worker.
 *  - Precaches the app shell, fonts and rough.js.
 *  - Static assets: served from cache first. App code/styles (src/, styles, html) are
 *    refreshed in the background so a new deploy is picked up on the next visit.
 *  - notes/*.json (and the notes index): network first, cache as offline fallback.
 *  - Non-GET and cross-origin requests are never touched.
 * Bump CACHE_VERSION to invalidate everything.
 */
const CACHE_VERSION = 'v3';
const CACHE = `scriptforge-${CACHE_VERSION}`;

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/styles/fonts.css',
  './assets/styles/design-system.css',
  './assets/styles/app.css',
  './assets/styles/panels.css',
  './assets/vendor/rough.js',
  './assets/brand/ruled-mark.svg',
  './assets/fonts/caveat_v23_Wnz6HAc5bAfYB2Q7aDYYmg8.woff2',
  './assets/fonts/caveat_v23_Wnz6HAc5bAfYB2Q7ZjYY.woff2',
  './assets/fonts/inter_v20_UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa25L7SUc.woff2',
  './assets/fonts/inter_v20_UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2',
  './assets/fonts/kalam_v18_YA9Qr0Wd4kDdMtD6GjLCkiQ4tg.woff2',
  './assets/fonts/kalam_v18_YA9Qr0Wd4kDdMtD6GjLMkiQ.woff2',
  './assets/fonts/indieflower_v24_m8JVjfNVeKWVnh3QMuKkFcZVZ0uH5dI.woff2',
  './assets/fonts/indieflower_v24_m8JVjfNVeKWVnh3QMuKkFcZVaUuH.woff2',
  './assets/fonts/patrickhand_v25_LDI1apSQOAYtSuYWp8ZhfYe8UMLLq7s.woff2',
  './assets/fonts/patrickhand_v25_LDI1apSQOAYtSuYWp8ZhfYe8XsLL.woff2',
  './assets/fonts/shadowsintolight_v22_UqyNK9UOIntux_czAvDQx_ZcHqZXBNQzdcD5.woff2',
  './assets/fonts/shadowsintolight_v22_UqyNK9UOIntux_czAvDQx_ZcHqZXBNQze8D59zQ.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // A missing optional file must not fail the whole install.
      Promise.all(PRECACHE.map((url) => cache.add(url).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('scriptforge-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}

/** Serve the cached copy immediately and refresh it in the background. */
async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request);
  const refresh = fetch(event.request).then((response) => {
    if (response && response.ok) cache.put(event.request, response.clone());
    return response;
  }).catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  return (await refresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  if (path.includes('/notes/') || path.includes('/mcp/')) {
    event.respondWith(networkFirst(request));
    return;
  }
  if (path.includes('/assets/fonts/') || path.includes('/assets/vendor/') || path.includes('/assets/brand/')) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (path.endsWith('/') || /\.(html|css|js|mjs|webmanifest|svg|json)$/.test(path)) {
    event.respondWith(staleWhileRevalidate(event));
  }
});
