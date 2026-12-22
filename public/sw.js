const ASSET_CACHE = 'p3r-immutable-assets-v1';
const APP_SHELL_PREFIX = 'p3r-app-shell-';
// v2: v1 could hold index.html under the name of a script.
const APP_SHELL_CACHE = `${APP_SHELL_PREFIX}v2`;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(APP_SHELL_PREFIX) && key !== APP_SHELL_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isDevModuleRequest(url) {
  return (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith('/@p3r/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        const hit = await cache.match(request);
        if (hit) {
          return hit;
        }
        const response = await fetch(request);
        if (response.ok && response.status === 200) {
          event.waitUntil(cache.put(request, response.clone()));
        }
        return response;
      })(),
    );
    return;
  }

  if (isDevModuleRequest(url)) {
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        const hit = await cache.match(request);
        if (hit) {
          return hit;
        }
        const response = await fetch(request);
        const isPage = (response.headers.get('content-type') ?? '').startsWith('text/html');
        if (response.status === 200 && !isPage) {
          event.waitUntil(cache.put(request, response.clone()));
        }
        return response;
      })(),
    );
    return;
  }

  if (request.mode === 'navigate' && !url.searchParams.has('replay')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(APP_SHELL_CACHE);
        try {
          const fresh = await fetch(request);
          if (fresh.ok && fresh.status === 200) {
            event.waitUntil(cache.put(request, fresh.clone()));
          }
          return fresh;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          throw new Error('Offline and no cached shell available');
        }
      })(),
    );
  }
});
