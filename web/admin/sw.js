const CACHE_NAME = 'carolas-green-admin-v3';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './login.html',
  './dashboard.html',
  './printTicket.html',
  './manifest.json',
  './css/admin-style.css',
  './js/admin-main.js',
  './js/admin-dashboard.js',
  './js/admin-bulk-upload.js',
  './js/mapas-admin-mejorado.js',
  '../js/auto-update.js',
  '../js/firebase-config.js',
  '../css/style.css',
  '../css/responsive.css'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        ASSETS_TO_CACHE.map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'no-store' });
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch (_) {
            // Ignorar fallos individuales para no bloquear la instalación del SW
          }
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    const hadOldCaches = cacheNames.some((name) => name !== CACHE_NAME);

    await Promise.all(
      cacheNames
        .filter((name) => name !== CACHE_NAME)
        .map((name) => caches.delete(name))
    );

    await self.clients.claim();

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach((client) => {
      client.postMessage({
        type: 'SW_UPDATED',
        cacheName: CACHE_NAME,
        hadOldCaches
      });
    });
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const networkResponse = await fetch(request.url, {
        cache: 'no-store',
        credentials: 'same-origin'
      });

      if (networkResponse.redirected && request.mode === 'navigate') {
        return Response.redirect(networkResponse.url, 302);
      }

      if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, networkResponse.clone());
      }

      return networkResponse;
    } catch (_) {
      const cachedResponse = await caches.match(request);
      if (cachedResponse) {
        return cachedResponse;
      }
      if (request.mode === 'navigate') {
        return caches.match('./index.html');
      }
      return new Response('Sin conexión', { status: 503, statusText: 'Service Unavailable' });
    }
  })());
});
