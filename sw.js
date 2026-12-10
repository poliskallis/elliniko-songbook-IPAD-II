const CACHE_NAME = 'elliniko-songbook-v1';
const CORE_FILES = [
  './',
  './index.html',
  './data/meta_index.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
];

// Install: αποθήκευση των βασικών αρχείων εκκίνησης
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const url of CORE_FILES) {
        try {
          const response = await fetch(url);
          if (response && (response.ok || response.type === 'opaque')) {
            await cache.put(url, response);
          }
        } catch (err) {
          // Αγνοούμε μεμονωμένη αποτυχία ώστε να μην κολλήσει η εγκατάσταση
        }
      }
    }).then(() => self.skipWaiting())
  );
});

// Activate: καθαρισμός παλαιότερων εκδόσεων cache αν αλλάξει το CACHE_NAME
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

// Fetch: Cache-first για shards & βιβλιοθήκες, Network-first για HTML/meta_index
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isAllowedCdn = url.hostname === 'cdnjs.cloudflare.com';
  if (!isSameOrigin && !isAllowedCdn) return;

  const isHtmlOrMeta =
    req.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html') ||
    url.pathname.endsWith('/data/meta_index.js');

  if (isHtmlOrMeta) {
    // Όταν υπάρχει internet φέρνει την τελευταία έκδοση και ενημερώνει την cache,
    // αλλιώς γυρίζει αυτόματα στο αποθηκευμένο αντίγραφο (offline).
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkRes;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((cached) => {
            if (cached) return cached;
            if (req.mode === 'navigate') return caches.match('./index.html');
            return Response.error();
          })
        )
    );
    return;
  }

  // Για όλα τα shards (shard_000..305.js) & CDN scripts: Cache-First
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((networkRes) => {
        if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      });
    })
  );
});
