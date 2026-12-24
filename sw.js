// Service worker: la app se abre desde el móvil, sin esperar a la red (salvo la búsqueda de música online).
// Al publicar cambios hay que subir el número de versión: así se descarga lo nuevo una sola vez.
// Aparte, para no bajarlos otra vez con cada versión: la librería de vídeo (LIB) y el recortador de fondos (carpeta bg, 31 MB, solo si se usa).
const CACHE = 'corte-v8', LIB = 'corte-lib-1.66.5', LIBS = ['vendor/mediabunny.min.mjs'];
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'js/app.js', 'js/core.js', 'js/kit.js', 'js/editor.js', 'js/media.js', 'js/scan.js', 'js/scan.worker.js', 'js/songs.js', 'js/free.js', 'js/catalog.js', 'js/sound.js', 'js/gl.js', 'js/render.js', 'js/player.js',
  'js/timeline.js', 'js/panels.js', 'js/music.js', 'js/export.js', 'js/ui.js', 'js/fragment.js', 'js/cut.js', 'js/cut.worker.js', 'js/cut.engine.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const KEEP = [CACHE, LIB, 'corte-fonts', 'corte-modelo-1'];
async function install(cache = 'reload') {
  const c = await caches.open(CACHE), l = await caches.open(LIB);
  await Promise.all([c.addAll(SHELL.map((u) => new Request(u, { cache }))), ...LIBS.map(async (u) => { // si una versión anterior ya la tenía, se aprovecha
    if (await l.match(u)) return; const had = await caches.match(u); if (had) return l.put(u, had); await l.add(u);
  })]);
  await self.skipWaiting();
}
self.addEventListener('install', (e) => e.waitUntil(install()));
// Solo se borran versiones viejas de Corte: las demás apps de la misma dirección (usuario.github.io) guardan aquí sus copias.
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('corte-') && !KEEP.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const open = {}, box = (n) => (open[n] ||= caches.open(n));
// Si otra app de la misma dirección (o el propio navegador) vacía la copia, se rehace sola al abrir con internet y así vuelve a funcionar sin conexión
const OURS = new Set([...SHELL, ...LIBS].map((u) => new URL(u, location).pathname)); let mending = null;
const mend = () => (mending ||= new Promise((r) => setTimeout(r, 2500)).then(() => install('no-cache')).catch(() => {}).then(() => { mending = null; }));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(box(u.pathname.includes('/vendor/') ? LIB : CACHE).then((c) => c.match(r, { ignoreSearch: true })).then((hit) => { if (!hit && OURS.has(u.pathname)) { const m = mend(); try { e.waitUntil(m); } catch {} } return hit || fetch(r); }));
  else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com')
    e.respondWith(box('corte-fonts').then((c) => c.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }))));
});
