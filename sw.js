// Service worker: la app se abre desde el móvil, sin esperar a la red (salvo la búsqueda de música online).
// Al publicar cambios hay que subir el número de versión: así se descarga todo de nuevo una sola vez.
// El recortador de fondos (carpeta bg, 31 MB) se guarda aparte la primera vez que se usa y no se vuelve a bajar con cada versión.
const CACHE = 'corte-v4';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/media.js', 'js/gl.js', 'js/render.js', 'js/player.js',
  'js/timeline.js', 'js/kit.js', 'js/panels.js', 'js/music.js', 'js/export.js', 'js/ui.js', 'js/fragment.js', 'js/cut.js', 'js/cut.worker.js', 'js/cut.engine.js', 'vendor/mediabunny.min.mjs',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![CACHE, 'corte-fonts', 'corte-modelo-1'].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(caches.open(CACHE).then((c) => c.match(r, { ignoreSearch: true })).then((hit) => hit || fetch(r)));
  else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com')
    e.respondWith(caches.open('corte-fonts').then((c) => c.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }))));
});
