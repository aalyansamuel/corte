// Reproducción de la vista previa: sincroniza <video> ocultos con el sonido y dibuja el canvas.
import { S, bus, layoutMain, activeMain, projDur, ovDur, clamp, toast, RATIOS } from './core.js';
import { start, stop, timeOf, leadTime, unlockAudio, mixTape, mixKey, hasSound, prepareMix } from './sound.js';
import { drawFrame, visualsAt, frameState } from './render.js';
import { getAudioBuffer, imageNow, getImage, warmImage, thumbNear, thumbAlone } from './media.js';

export const PV = { canvas: null, ctx: null, W: 0, H: 0, q: 1, peek: null, ratio: '' }; // q: nitidez durante la reproducción (baja sola si el móvil no llega)
// instante que se ve: el del cabezal o, al recortar, el del borde que se está moviendo. Al final del todo se queda en la última imagen
export const viewT = () => Math.max(0, Math.min(PV.peek ?? S.t, projDur() - 1e-3));
export function peek(t) { if (PV.peek === t) return; PV.peek = t; if (S.project && !S.playing) { syncVideos(viewT(), false); requestDraw(); } }
const els = new Map(); // clipId -> <video>
let raf = 0, dirty = false, clock = null, voice = null, playsKey = '', fresh = false, lastKey = '', aheadAt = 0;

export function initPlayer() {
  PV.canvas = document.getElementById('pv'); PV.ctx = PV.canvas.getContext('2d', { alpha: false });
  new ResizeObserver(() => resizePreview()).observe(document.getElementById('stage'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => requestDraw());
  bus.on('change', () => {
    if (S.project.ratio !== PV.ratio) resizePreview(); // también al deshacer un cambio de formato
    if (!S.grab && S.t > projDur()) { S.t = projDur(); bus.emit('time'); } // el cabezal no se queda fuera si el montaje se acorta
    const now = lookNow(); if (now !== look || S.project !== mine) { look = now; mine = S.project; syncVideos(S.playing ? S.t : viewT(), S.playing && !clock.still); const n = performance.now(); if (!S.playing && n - moved < 130) rough(); moved = n; requestDraw(); }
    soundSoon();
  });
  bus.on('media', () => { requestDraw(); soundSoon(); });
  bus.on('thumb', (id) => { if (!S.playing && S.project && visualsAt(viewT()).some(({ c }) => c.mid === id)) requestDraw(); });
}
// Lo que se está viendo, resumido. Si un cambio no lo toca (el volumen, un clip que no está en pantalla…), no hace falta volver a dibujarlo
const HEARD = new Set(['vol', 'mute', 'fadeIn', 'fadeOut', 'name', 'src']), visible = (k, v) => (HEARD.has(k) ? undefined : v); let look = '', mine = null, moved = 0;
function lookNow() {
  const p = S.project, t = viewT(), am = activeMain(t);
  return JSON.stringify([t, p.ratio, p.bg, am && [am.type, am.p, am.a.start, am.a.d, am.a.c, am.b && [am.b.start, am.b.d, am.b.c]], p.ovl.filter((o) => t >= o.start && t < o.start + ovDur(o)), S.sel?.id], visible);
}
export function resizePreview() {
  const st = document.getElementById('stage'); if (!S.project || !st.clientWidth) return;
  const [a, b] = RATIOS[S.project.ratio] || [9, 16]; const pad = 12; PV.ratio = S.project.ratio;
  const aw = st.clientWidth - pad * 2, ah = st.clientHeight - pad * 2;
  const s = Math.min(aw / a, ah / b), cw = Math.floor(a * s), ch = Math.floor(b * s);
  const dpr = Math.min(window.devicePixelRatio || 1, 3), k = Math.min(dpr, 1280 / Math.max(cw, ch)) * (S.playing ? PV.q : 1);
  PV.canvas.style.width = cw + 'px'; PV.canvas.style.height = ch + 'px';
  PV.W = Math.round(cw * k); PV.H = Math.round(ch * k);
  if (PV.canvas.width !== PV.W || PV.canvas.height !== PV.H) { PV.canvas.width = PV.W; PV.canvas.height = PV.H; }
  requestDraw();
}

// ---------- fuente de fotogramas para la vista previa ----------
const HAS_FCB = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
function watch(v) { // avisa cuando el vídeo muestra un fotograma nuevo: solo entonces se redibuja
  if (!HAS_FCB || v._watch) return; v._watch = true;
  const cb = () => { fresh = true; v._rev++; if (v._watch) v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb);
}
// si un vídeo se queda sin cargar (memoria justa, navegador atascado), se vuelve a abrir; mientras, se ven sus miniaturas
function nurse(v, rec, n = 0) {
  setTimeout(() => {
    if (!v.isConnected || v.readyState > 0 || n > 3) return;
    if (v._url) URL.revokeObjectURL(v._url); v.src = v._url = URL.createObjectURL(rec.blob); v.load(); nurse(v, rec, n + 1);
  }, 1200 + n * 1200);
}
const wantAt = new Map(); let stuck = false; // instante pedido a cada clip; stuck: alguno activo aún no tiene imagen
function el(c, act) {
  let v = els.get(c.id);
  const rec = S.media.get(c.mid); if (!rec) return null;
  if (v && v._mid === c.mid) return v;
  if (v) dropEl(c.id);
  if (act) for (const [id, o] of els) if (o._mid === c.mid && !act.has(id) && o._next !== id) { els.delete(id); els.set(c.id, o); return o; } // reutiliza el reproductor que ya tiene ese vídeo abierto
  v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v._mid = c.mid; v._rev = 0; // _rev: cambia con cada imagen nueva
  v.src = rec.url; document.getElementById('vhost').append(v);
  v.addEventListener('seeked', () => { v._rev++; if (v._want != null && !S.playing) { const w = v._want; v._want = null; if (Math.abs(v.currentTime - w) > 0.03) { if (scrubbing && v.fastSeek) v.fastSeek(w); else v.currentTime = w; } } requestDraw(); });
  v.addEventListener('loadeddata', () => { v._rev++; requestDraw(); syncVideos(S.playing ? S.t : viewT(), S.playing && !clock.still); });
  watch(v); nurse(v, rec); els.set(c.id, v); return v;
}
function dropEl(id) { const v = els.get(id); if (!v) return; v._watch = false; if (v._url) URL.revokeObjectURL(v._url); try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} v.remove(); els.delete(id); }
const asFrame = (q, o) => { const el = thumbAlone(q); return el ? { el, w: el.width, h: el.height, ...o } : null; }; // mientras llega la imagen buena
// vídeo que este navegador no sabe enseñar (HEVC en algunos ordenadores): se avisa en su sitio en vez de dejarlo en negro
function blindFrame(r) {
  if (!r._note) {
    const c = (r._note = document.createElement('canvas')), k = 720 / Math.max(r.w, r.h); c.width = Math.round(r.w * k); c.height = Math.round(r.h * k); const x = c.getContext('2d');
    x.fillStyle = '#1b1b1f'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#b9b9c2'; x.font = '600 24px -apple-system,sans-serif'; x.textAlign = 'center'; x.fillText('Vista previa no disponible', c.width / 2, c.height / 2 - 8); x.fillText('en este navegador', c.width / 2, c.height / 2 + 24);
  }
  return { el: r._note, w: r.w, h: r.h, opaque: true, still: r.id };
}
export const previewSource = {
  maxSide: 1280,
  get fast() { return S.playing || sliding; }, // en marcha, suavizado sencillo; en pausa, el mejor
  still: (o) => !S.playing && S.sel && S.sel.id === o.id,
  frame(c) {
    if (c.kind === 'image') {
      const im = imageNow(c.mid, 1600);
      if (!im) { getImage(c.mid, 1600, 'look').then(requestDraw).catch(() => {}); return asFrame(S.media.get(c.mid)?.thumbImgs?.[0], { orig: c.orig }); }
      const r = S.media.get(c.mid); return { el: im, w: im.width, h: im.height, still: c.mid, orig: c.orig, opaque: r.opaque ?? /jpe?g|heic|heif/i.test(r.type) };
    }
    const r = S.media.get(c.mid); if (r?.blind) return blindFrame(r);
    const v = els.get(c.id) || el(c);
    if (v && v.readyState >= 2 && v.videoWidth) return { el: v, w: v.videoWidth, h: v.videoHeight, opaque: true, bgId: S.playing ? c.id : null, rev: S.playing ? null : v._rev };
    return asFrame(thumbNear(r, wantAt.get(c.id) ?? c.in), { opaque: true });
  },
  img(mid) { const im = imageNow(mid, 600); if (!im) warmImage(mid, 600).then(requestDraw).catch(() => {}); return im; },
  back(mid) { const im = imageNow(mid, 1600); if (!im) warmImage(mid, 1600).then(requestDraw).catch(() => {}); return im; }, // foto elegida como fondo
};

export function syncVideos(t, playing, L = S.project && layoutMain()) {
  if (!S.project) return;
  const act = visualsAt(t, L), keep = new Set(), now = performance.now(); stuck = false;
  for (const { c } of act) if (c.kind === 'video') keep.add(c.id);
  for (const { c, srcT } of act) {
    if (c.kind !== 'video' || S.media.get(c.mid)?.blind) continue; wantAt.set(c.id, srcT);
    const v = el(c, keep); if (!v || v.readyState < 2) stuck = true; if (!v || v.readyState < 1) continue;
    v._next = null;
    if (playing) {
      const off = v.currentTime - srcT;
      if (v.paused) { if (Math.abs(off) > 0.05) v.currentTime = srcT; v.playbackRate = c.speed; v._rateAt = now; v.play().catch(() => {}); }
      else if (Math.abs(off) > 0.35) { if (!v.seeking) v.currentTime = srcT; }
      else if (now - (v._rateAt || 0) > 350) { // desfases pequeños: se corrigen con la velocidad, sin saltos
        v._rateAt = now; const r = Math.abs(off) > 0.045 ? c.speed * (1 - clamp(off * 0.7, -0.08, 0.08)) : c.speed;
        if (Math.abs(v.playbackRate - r) > 0.004) v.playbackRate = r;
      }
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - srcT) > 0.015) { if (v.seeking) v._want = srcT; else { v._want = null; if (scrubbing && v.fastSeek) v.fastSeek(srcT); else v.currentTime = srcT; } }
    }
  }
  if (!playing && now - aheadAt > 150 && act.length) { // las fotos de al lado se van preparando
    aheadAt = now; const i = L.findIndex((e) => e.c === act[0].c); for (const e of [L[i + 1], L[i - 1]]) if (i >= 0 && e?.c.kind === 'image' && !imageNow(e.c.mid)) getImage(e.c.mid, 1600, 'calm').catch(() => {});
  }
  if (playing && now - aheadAt > 200) { // deja preparado el siguiente clip
    aheadAt = now;
    for (const { c } of [...visualsAt(t + 0.7, L), ...visualsAt(t + 1.4, L)]) {
      if (c.kind === 'image' && !imageNow(c.mid)) warmImage(c.mid).catch(() => {}); // y la siguiente foto
      if (c.kind !== 'video' || keep.has(c.id) || S.media.get(c.mid)?.blind) continue;
      if (act.some(({ c: a }) => a.mid === c.mid && a.speed === c.speed && Math.abs(a.out - c.in) < 0.04)) continue; // corte continuo: sigue el mismo reproductor
      const v = el(c, keep); keep.add(c.id); if (!v) continue; v._next = c.id;
      if (v.paused && !v.seeking && v.readyState >= 1 && Math.abs(v.currentTime - c.in) > 0.05) v.currentTime = c.in;
    }
  }
  for (const [id, v] of els) if (!keep.has(id) && !v.paused) v.pause();
  if (els.size > 6 && !S.grab) for (const id of [...els.keys()]) if (!keep.has(id) && els.size > 4) dropEl(id);
}
export function dropAllVideos() { wantAt.clear(); for (const id of [...els.keys()]) dropEl(id); }

// ---------- sonido ----------
// Pone a sonar el montaje desde `t`. Lo que aún se esté descodificando se incorpora en cuanto esté
function sound(t) {
  voice = null; stop(); playsKey = mixKey(); for (const id of new Set([...S.project.aud, ...S.project.main, ...S.project.ovl].map((x) => x.mid))) { const r = S.media.get(id); if (r && r.kind !== 'image' && !r._ab && !r._abP) getAudioBuffer(r).then((b) => b && bus.emit('media', r.id)); }
  if (silent || !hasSound()) return false;
  voice = start(mixTape, t, projDur(), { onstop: pause, onfail: () => { pause(); toast('El sonido no ha arrancado. Toca ▶ otra vez.'); } }); return true; // onstop: lo ha parado el iPhone (una llamada, los auriculares, la pantalla de bloqueo)
}
let restartT = 0;
function soundSoon() { // solo si ha cambiado algo que se oye
  if (!S.playing) return prepareMix(); clearTimeout(restartT);
  restartT = setTimeout(() => { if (S.playing && !silent && mixKey() !== playsKey) sound(Math.min(projDur() - 0.01, now() + leadTime())); }, 140);
}

// ---------- transporte ----------
let frames = 0, lastTs = 0, winT = 0;
let silent = false, aside = false, asideAt = 0; // silent: reproducir sin sonido (mientras se graba la voz); aside: la imagen solo acompaña al selector de canción
export function play(mute = false) {
  if (!S.project) return; const T = projDur(); if (T <= 0) return;
  silent = mute === true; aside = false; if (!silent) unlockAudio(); scrubbing = sliding = false; PV.peek = null;
  if (S.t >= T - 0.05) S.t = 0;
  S.playing = true; clock = tick(S.t, sound(S.t)); lastTs = frames = fpsBefore = 0; dirty = true;
  if (PV.q < 1) resizePreview();
  syncVideos(S.t, !clock.still); bus.emit('play'); if (!raf) raf = requestAnimationFrame(loop);
}
export function pause() {
  if (!S.playing) return; S.playing = false; clearTimeout(restartT); if (voice) stop(voice); voice = null;
  for (const v of els.values()) if (!v.paused) v.pause();
  syncVideos(viewT(), false); bus.emit('play'); if (PV.q < 1) resizePreview(); requestDraw(); prepareMix();
}
// mientras algo se mueve con el dedo se dibuja con un suavizado sencillo; al parar, con el mejor
function rough() { sliding = true; clearTimeout(settleT); settleT = setTimeout(() => { sliding = false; if (S.playing || !S.project) return; if (scrubbing) { scrubbing = false; syncVideos(viewT(), false); } requestDraw(); }, 110); }
export const toggle = () => (S.playing ? pause() : play());
// Solo la imagen, para que acompañe a la canción mientras se elige la parte: el sonido lo lleva el selector
export function follow(t) {
  const T = projDur(); if (!S.project || !(T > 0)) return; silent = aside = true; S.t = clamp(t, 0, T - 0.02); S.playing = true; clock = tick(S.t, false); lastTs = frames = fpsBefore = 0; PV.peek = null; dirty = true; if (PV.q < 1) resizePreview(); syncVideos(S.t, true); if (!raf) raf = requestAnimationFrame(loop);
}
export function unfollow(t = null) { // se para; con `t`, vuelve además a donde estaba el cabezal
  const was = S.playing && aside; aside = false; if (was) { S.playing = false; for (const v of els.values()) if (!v.paused) v.pause(); } if (t != null) S.t = clamp(t, 0, projDur());
  if (!S.project || (!was && t == null)) return; syncVideos(viewT(), false); if (t != null) bus.emit('time'); if (was && PV.q < 1) resizePreview(); requestDraw();
}
let scrubbing = false, sliding = false, settleT = 0, scrubT = 0, scrubAt = 0; // sliding: el dedo mueve la línea de tiempo; scrubbing: además, muy rápido
export function seek(t, scrub = false) {
  if (!S.project) return; S.t = clamp(t, 0, projDur()); PV.peek = null;
  if (scrub) { // arrastrando rápido: se salta a fotogramas clave y se afina al soltar
    const n = performance.now(); scrubbing = Math.abs(S.t - scrubT) / Math.max(1, n - scrubAt) > 0.004; scrubT = S.t; scrubAt = n;
    rough();
  } else scrubbing = sliding = false;
  bus.emit('time');
  if (S.playing) { clock = tick(S.t, sound(S.t)); syncVideos(S.t, !clock.still); }
  else { syncVideos(viewT(), false); prepareMix(); }
  // al deslizar solo se redibuja si cambia lo que se ve; cuando el vídeo entrega el fotograma nuevo, avisa él
  const st = frameState(viewT()); if (!scrub || st.dyn || stuck || st.key !== lastKey) requestDraw(); lastKey = st.key;
}
// El tiempo lo marca el sonido: mientras arranca (o si se queda parado) todo le espera en el sitio y, cuando suena, el reloj del
// sistema, que va más fino, lo sigue de cerca. Si no llega a sonar, la reproducción continúa y el sonido se incorpora cuando pueda.
const tick = (t, still) => { const n = performance.now(); return { t, n, n0: n, still, a: -1, an: n }; };
function now() {
  const c = clock, n = performance.now(), a = timeOf(voice), dt = (n - c.n) / 1000; c.n = n;
  if (a == null) { c.still = c.still && n - c.n0 < 2000; return c.still ? c.t : (c.t += dt); }
  if (a !== c.a) { c.a = a; c.an = n; } else if (n - c.an > 120) { c.still = true; return c.t; }
  const d = a - c.t - dt; c.t = c.still || Math.abs(d) > 0.15 ? a : c.t + dt + d * 0.1; c.still = false; return c.t;
}
export function requestDraw() { dirty = true; if (!raf) raf = requestAnimationFrame(loop); }
// Si la reproducción no llega a ~40 imágenes por segundo, se dibuja con menos píxeles (en pausa vuelve a ser nítida).
// Si bajar no ayuda (p. ej. el modo de bajo consumo limita a 30), se recupera la nitidez y no se vuelve a intentar.
let fpsBefore = 0, locked = false;
function adapt(ts) {
  if (locked) return; if (!lastTs || ts - lastTs > 500) { lastTs = winT = ts; frames = 0; return; }
  lastTs = ts; frames++; const w = ts - winT; if (w < 700 || frames < 4) return;
  const fps = (frames * 1000) / w; winT = ts; frames = 0;
  if (fpsBefore) { const better = fps > fpsBefore * 1.12; fpsBefore = 0; if (!better) { locked = true; PV.q = 1; resizePreview(); return; } }
  if (fps < 40 && PV.q > 0.5) { fpsBefore = fps; PV.q = PV.q > 0.8 ? 0.7 : 0.5; resizePreview(); }
}
function loop(ts) {
  raf = 0;
  if (!S.project || !PV.ctx) return;
  if (aside && S.playing) { if (ts - asideAt < 28) { raf = requestAnimationFrame(loop); return; } asideAt = ts; } // 30 imágenes por segundo bastan, y así deslizar la onda va siempre fluido
  let need = false;
  if (S.playing) {
    const T = projDur(); let t = now(); if (!aside) adapt(ts || performance.now());
    if (t >= T) { t = T; S.t = T; pause(); need = true; }
    const L = layoutMain(); S.t = t; if (S.playing) syncVideos(t, !clock.still, L); if (!aside) bus.emit('time'); // con el selector abierto, la línea de tiempo está tapada
    const st = frameState(viewT(), L); if (st.dyn || st.key !== lastKey || (st.vids.length && (fresh || stuck || !HAS_FCB))) need = true; lastKey = st.key;
  }
  if (need || dirty) { dirty = fresh = false; drawFrame(PV.ctx, PV.W, PV.H, viewT(), previewSource); bus.emit('drawn'); }
  if (S.playing && !raf) raf = requestAnimationFrame(loop);
}
