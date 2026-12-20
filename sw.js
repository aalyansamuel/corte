// Service worker: la app funciona sin conexión (salvo la búsqueda de música online).
const CACHE = 'corte-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/media.js', 'js/gl.js', 'js/render.js', 'js/player.js',
  'js/timeline.js', 'js/kit.js', 'js/panels.js', 'js/music.js', 'js/export.js', 'js/ui.js', 'vendor/mediabunny.min.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'corte-fonts').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(caches.match(r, { ignoreSearch: true }).then((hit) => {
      const net = fetch(r).then((res) => { if (res.ok) { const cl = res.clone(); caches.open(CACHE).then((c) => c.put(r, cl)); } return res; }).catch(() => hit);
      return hit || net;
    }));
  } else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open('corte-fonts').then((c) => c.match(r).then((hit) => hit || fetch(r).then((res) => { c.put(r, res.clone()); return res; }))));
  }
});
