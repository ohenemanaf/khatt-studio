// Khatt Studio v5.0 — Offline-First Service Worker
const CACHE_NAME = 'khatt-studio-v5';
const PRECACHE_ASSETS = [
    './',
    './index.html',
    './css/styles.css',
    './manifest.json',
    './icons/icon.svg',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './og-image.png',
    './js/data.js',
    './js/engine.js',
    './js/optimizer.js',
    './js/vector-engine.js',
    './js/tide-download.js',
    './js/exporter.js',
    './js/app.js',
    './vendor/harfbuzzjs/dist/index.mjs',
    './vendor/harfbuzzjs/dist/harfbuzz.wasm',
    './fonts/Amiri-Bold.ttf',
    './fonts/ReemKufi-VF.ttf',
    './fonts/ArefRuqaa-Bold.ttf',
    './fonts/Gulzar-Regular.ttf',
    './fonts/ScheherazadeNew-Bold.ttf',
    './fonts/Montserrat-VF.ttf',
    './fonts/BebasNeue-Regular.ttf',
    './fonts/PlayfairDisplay-VF.ttf',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(PRECACHE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    event.respondWith(
        caches.match(req).then((cached) => {
            const networkFetch = fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                    }
                    return res;
                })
                .catch(() => cached);
            return cached || networkFetch;
        })
    );
});
