/* أكاديمية — service worker: offline first */
const CACHE = 'academy-v76';
const BOOKS_CACHE = 'academy-books';
const CORE = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'assets/fonts/cairo.woff2',
  'assets/fonts/baloo.woff2',
  'assets/fonts/amiri-quran.woff2',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'data/curriculum.json',
  'data/quran.json',
  'data/books.json',
  'data/exams.json',
  'data/reviews.json',
  'data/games.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // audio comes from everyayah.com: always network

  // content JSON: serve cached, refresh in background
  if (url.pathname.includes('/data/')) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const cached = await c.match(req);
        const network = fetch(req).then((res) => {
          if (res && res.ok) c.put(req, res.clone());
          return res;
        }).catch(() => null);
        return cached || network || new Response('{}', { headers: { 'Content-Type': 'application/json' } });
      })
    );
    return;
  }

  // books: serve from cache when we have it; otherwise let the browser stream
  // straight from the server (pdf.js uses HTTP range requests, which a service
  // worker would defeat by downloading the whole file first).
  if (url.pathname.includes('/books/')) {
    e.respondWith(
      caches.open(BOOKS_CACHE).then(async (c) => (await c.match(req)) || fetch(req))
    );
    return;
  }

  // app shell: cache first
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match('index.html')))
  );
});
