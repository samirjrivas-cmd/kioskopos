/* KioskoPOS Offline-First Service Worker */
const CACHE_VERSION = '__KIOSKOPOS_CACHE_VERSION__';
const STATIC_CACHE = `kioskopos-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `kioskopos-runtime-${CACHE_VERSION}`;
const API_CACHE = `kioskopos-api-${CACHE_VERSION}`;

const PRECACHE_ASSETS = __KIOSKOPOS_PRECACHE_ASSETS__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('kioskopos-') &&
                key !== STATIC_CACHE &&
                key !== RUNTIME_CACHE &&
                key !== API_CACHE
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isApiRequest(url) {
  return (
    url.pathname.startsWith('/api/') ||
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('dolarapi.com') ||
    url.hostname.includes('yadio.io')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // 1. APIs (Supabase / BCV / Tasas): NetworkFirst (nunca cachear endpoints auth)
  if (isApiRequest(url)) {
    const isAuthEndpoint = url.pathname.includes('/auth/v1/');
    if (isAuthEndpoint) return;

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type !== 'opaque') {
            const copy = response.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 2. Navegación SPA (HTML): NetworkFirst con fallback instantáneo a /index.html en caché
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('/index.html');
          if (cachedIndex) return cachedIndex;
          return caches.match('/');
        })
    );
    return;
  }

  // 3. Assets inmutables de Vite (/assets/*): CacheFirst para arranque instantáneo offline
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      })
    );
    return;
  }

  // 4. Otros recursos estáticos (íconos, fuentes, imágenes): StaleWhileRevalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
