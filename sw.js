const APP_VERSION = 'v4.2-20261211-161207-5494f8b';
const APP_CACHE_NAME = `elliniko-songbook-app-${APP_VERSION}`;
const SHARD_CACHE_NAME = 'elliniko-songbook-v1';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './data/meta_index.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE_NAME).then((cache) => {
      return Promise.all(
        APP_SHELL_ASSETS.map((url) =>
          fetch(new Request(url, { cache: 'reload' }))
            .then((res) => {
              if (res && res.ok) {
                return cache.put(url, res);
              }
            })
            .catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          // Alte App-/SW-Caches automatisch löschen, Offline-Shards (SHARD_CACHE_NAME) behalten
          if (name.startsWith('elliniko-songbook-app-') && name !== APP_CACHE_NAME) {
            return caches.delete(name);
          }
          if (name !== APP_CACHE_NAME && name !== SHARD_CACHE_NAME && name.includes('songbook')) {
            return caches.delete(name);
          }
          return Promise.resolve();
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CLEAR_APP_CACHE') {
    event.waitUntil(
      caches.keys().then((names) =>
        Promise.all(
          names
            .filter((n) => n !== SHARD_CACHE_NAME)
            .map((n) => caches.delete(n))
        )
      )
    );
  }
});

function isHtmlOrAppShellRequest(request) {
  if (request.mode === 'navigate') return true;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/sw.js') ||
    url.pathname.endsWith('/data/meta_index.js')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Für index.html / Navigation / App-Shell: Network-First, damit neue GitHub-Versionen sofort ankommen
  if (isHtmlOrAppShellRequest(request)) {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const clone = networkRes.clone();
            caches.open(APP_CACHE_NAME).then((cache) => {
              cache.put(request, clone).catch(() => {});
            });
          }
          return networkRes;
        })
        .catch(async () => {
          const appCached = await caches.match(request, { cacheName: APP_CACHE_NAME });
          if (appCached) return appCached;
          const shardCached = await caches.match(request, { cacheName: SHARD_CACHE_NAME });
          if (shardCached) return shardCached;
          return caches.match('./index.html');
        })
    );
    return;
  }

  // Für Shard- und sonstige lokale Dateien: Cache-First (Offline-fähig), mit Netzwerk-Fallback
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((res) => {
        if (res && res.ok && url.pathname.includes('/data/')) {
          const clone = res.clone();
          caches.open(SHARD_CACHE_NAME).then((cache) => {
            cache.put(request, clone).catch(() => {});
          });
        }
        return res;
      });
    })
  );
});
