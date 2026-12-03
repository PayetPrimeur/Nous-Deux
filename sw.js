// Mode hors ligne : l'app s'ouvre même sans réseau (exigé par l'App Store pour une app web emballée).
// Stratégie « réseau d'abord » : on prend toujours la dernière version, et le cache sert de secours.
const CACHE = 'nous-deux-v20';
const SHELL = [
  './', 'index.html', 'css/style.css?v=18', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/sky.js', 'js/data.js', 'js/views-couple.js', 'js/views-agenda.js', 'js/views-live.js', 'js/views-canape.js', 'js/questions/live.js', 'js/firebase-config.js',
  'js/questions/daily.js', 'js/questions/daily-choice.js', 'js/questions/wyr.js', 'js/questions/know.js', 'js/questions/who.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const cacheable = url.origin === location.origin || url.hostname.endsWith('gstatic.com') || url.hostname === 'fonts.googleapis.com';
  if (!cacheable) return;
  e.respondWith(
    fetch(req, url.origin === location.origin ? { cache: 'no-cache' } : {}).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('index.html')))
  );
});
