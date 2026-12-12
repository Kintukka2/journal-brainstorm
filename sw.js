// Folio service worker: offline shell + runtime cache for fonts.
const VERSION = 'folio-v11';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/book.js', 'js/nlp.js', 'js/store.js', 'js/tasks.js', 'js/util.js', 'js/visuals.js', 'js/voice.js', 'js/ai.js', 'js/native.js', 'js/drawpad.js', 'js/awake.js',
  'vendor/rough.esm.js', 'vendor/fonts/fonts.css', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.hostname === 'api.anthropic.com') return;
  const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname) || url.hostname === 'esm.sh';
  if (isFont) {
    // cache-first for fonts & the SDK module
    e.respondWith(caches.open(VERSION + '-rt').then(async (c) => {
      const hit = await c.match(request);
      if (hit) return hit;
      const res = await fetch(request);
      if (res.ok || res.type === 'opaque') c.put(request, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  // network-first for the app shell so updates land straight away; cache keeps it working offline
  e.respondWith(caches.open(VERSION).then(async (c) => {
    try {
      const res = await fetch(request, { cache: 'no-cache' });
      if (res.ok) c.put(request, res.clone());
      return res;
    } catch {
      return (await c.match(request, { ignoreSearch: request.mode === 'navigate' })) || (await c.match('index.html'));
    }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => 'focus' in x);
    return c ? c.focus() : self.clients.openWindow('./?do=tasks');
  }));
});
