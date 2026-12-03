/* 오프라인 실행용 Service Worker (iPhone 홈 화면 PWA 지원) */
const CACHE = 'fx570es-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './icon-180.png',
  './icon-512.png',
  './css/style.css',
  './js/complex.js',
  './js/data.js',
  './js/tokens.js',
  './js/parser.js',
  './js/linalg.js',
  './js/evaluator.js',
  './js/numfmt.js',
  './js/surd.js',
  './js/solver.js',
  './js/editor.js',
  './js/keymap.js',
  './js/calc.js',
  './js/menus.js',
  './js/calcsolve.js',
  './js/modes.js',
  './js/storage.js',
  './js/ui.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
