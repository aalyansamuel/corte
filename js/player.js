// Reproducción de la vista previa: sincroniza <video> ocultos, programa el audio con Web Audio y dibuja el canvas.
import { S, bus, ac, unlockAudio, layoutMain, projDur, ovDur, clamp, RATIOS } from './core.js';
import { drawFrame, visualsAt, frameState } from './render.js';
import { getAudioBuffer, imageNow, warmImage } from './media.js';

export const PV = { canvas: null, ctx: null, W: 0, H: 0, q: 1, peek: null, ratio: '' }; // q: nitidez durante la reproducción (baja sola si el móvil no llega)
// instante que se ve: el del cabezal o, al recortar, el del borde que se está moviendo. Al final del todo se queda en la última imagen
export const viewT = () => Math.max(0, Math.min(PV.peek ?? S.t, projDur() - 1e-3));
export function peek(t) { if (PV.peek === t) return; PV.peek = t; if (S.project && !S.playing) { syncVideos(viewT(), false); requestDraw(); } }
const els = new Map(); // clipId -> <video>
let raf = 0, dirty = false, clock = null, voices = [], master = null, fresh = false, lastKey = '', aheadAt = 0;

export function initPlayer() {
  PV.canvas = document.getElementById('pv'); PV.ctx = PV.canvas.getContext('2d', { alpha: false });
  new ResizeObserver(() => resizePreview()).observe(document.getElementById('stage'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => requestDraw());
  bus.on('change', () => {
    if (S.project.ratio !== PV.ratio) resizePreview(); // también al deshacer un cambio de formato
    if (!S.grab && S.t > projDur()) { S.t = projDur(); bus.emit('time'); } // el cabezal no se queda fuera si el montaje se acorta
    syncVideos(S.playing ? S.t : viewT(), S.playing); requestDraw(); if (S.playing) restartAudioSoon();
  });
  bus.on('media', () => { requestDraw(); if (S.playing) restartAudioSoon(); });
  bus.on('thumb', () => { if (!S.playing) requestDraw(); });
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
  const cb = () => { fresh = true; if (v._watch) v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb);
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
  v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v._mid = c.mid;
  v.src = rec.url; document.getElementById('vhost').append(v);
  v.addEventListener('seeked', () => { if (v._want != null && !S.playing) { const w = v._want; v._want = null; if (Math.abs(v.currentTime - w) > 0.03) { if (scrubbing && v.fastSeek) v.fastSeek(w); else v.currentTime = w; } } requestDraw(); });
  v.addEventListener('loadeddata', () => { requestDraw(); syncVideos(S.playing ? S.t : viewT(), S.playing); });
  watch(v); nurse(v, rec); els.set(c.id, v); return v;
}
function dropEl(id) { const v = els.get(id); if (!v) return; v._watch = false; if (v._url) URL.revokeObjectURL(v._url); try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} v.remove(); els.delete(id); }
function thumbFallback(c, srcT) {
  const rec = S.media.get(c.mid); const th = rec && rec.thumbImgs; if (!th || !th.length) return null;
  let best = th[0]; for (const x of th) if (Math.abs(x.t - srcT) < Math.abs(best.t - srcT)) best = x;
  return best.img.complete && best.img.naturalWidth ? { el: best.img, w: best.img.naturalWidth, h: best.img.naturalHeight } : null;
}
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
      if (!im) { warmImage(c.mid, 1600).then(requestDraw).catch(() => {}); const rec = S.media.get(c.mid); const t = rec && rec.thumbImgs && rec.thumbImgs[0]; return t && t.img.naturalWidth ? { el: t.img, w: t.img.naturalWidth, h: t.img.naturalHeight, orig: c.orig } : null; }
      const r = S.media.get(c.mid); return { el: im, w: im.width, h: im.height, still: c.mid, orig: c.orig, opaque: r.opaque ?? /jpe?g|heic|heif/i.test(r.type) };
    }
    const r = S.media.get(c.mid); if (r?.blind) return blindFrame(r);
    const v = els.get(c.id) || el(c);
    if (v && v.readyState >= 2 && v.videoWidth) return { el: v, w: v.videoWidth, h: v.videoHeight, opaque: true, bgId: S.playing ? c.id : null };
    return thumbFallback(c, wantAt.get(c.id) ?? c.in);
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

// ---------- audio ----------
export function audioItems(p = S.project) {
  const L = layoutMain(p), items = []; let prev = null;
  L.forEach((e, k) => {
    const c = e.c; if (c.kind !== 'video' || c.mute || c.vol <= 0) { prev = null; return; }
    const prevTr = k > 0 ? L[k - 1].tr : 0, fi = Math.max(c.fadeIn || 0, prevTr), fo = Math.max(c.fadeOut || 0, e.tr);
    // un clip dividido suena como si siguiera entero: sin costuras en el corte
    if (prev && prev.mid === c.mid && prev.speed === c.speed && prev.vol === c.vol && !prev.fadeOut && !fi && Math.abs(prev.in + prev.dur * prev.speed - c.in) < 2e-3) { prev.dur = e.end - prev.start; prev.fadeOut = fo; return; }
    items.push((prev = { mid: c.mid, start: e.start, dur: e.d, in: c.in, speed: c.speed, vol: c.vol, fadeIn: fi, fadeOut: fo }));
  });
  for (const o of p.ovl) if (o.type === 'media' && o.kind === 'video' && !o.mute && o.vol > 0) items.push({ mid: o.mid, start: o.start, dur: ovDur(o), in: o.in, speed: o.speed, vol: o.vol, fadeIn: o.fadeIn || 0, fadeOut: o.fadeOut || 0 });
  for (const a of p.aud) if (a.vol > 0) items.push({ mid: a.mid, start: a.start, dur: a.dur, in: a.in, speed: a.speed || 1, vol: a.vol, fadeIn: a.fadeIn || 0, fadeOut: a.fadeOut || 0 });
  return items;
}
// ¿puede la mezcla pasarse de volumen? Con un solo sonido a la vez y sin subirlo, no: entonces suena tal cual, sin tocarlo
export function mayClip(items) {
  if (items.some((x) => x.vol > 1.001)) return true;
  const s = [...items].sort((a, b) => a.start - b.start); let end = -1;
  for (const x of s) { if (x.start < end - 1e-3) return true; end = Math.max(end, x.start + x.dur); }
  return false;
}
export function makeMaster(ctx, out = ctx.destination) { // limitador para la escucha: solo actúa en los picos
  const comp = ctx.createDynamicsCompressor(), g = ctx.createGain();
  comp.threshold.value = -1.5; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.15;
  g.gain.value = Math.pow(10, (-1.425 * 0.6) / 20); // el compresor del navegador sube el volumen por su cuenta: se compensa
  comp.connect(g); g.connect(out); return comp;
}
// programa las fuentes de audio; `at` es el tiempo del contexto que corresponde a t0
export function schedule(ctx, dest, items, t0, T, at, bufOf) {
  const nodes = [];
  for (const it of items) {
    const buf = bufOf(it.mid); if (!buf) continue;
    const s = it.start, e = Math.min(it.start + it.dur, T); if (e <= t0 + 1e-3) continue;
    const from = Math.max(s, t0), off = it.in + (from - s) * it.speed;
    if (off >= buf.duration - 1e-3) continue;
    const env = (x) => { let v = it.vol; if (it.fadeIn > 0 && x < s + it.fadeIn) v *= clamp((x - s) / it.fadeIn, 0, 1); if (it.fadeOut > 0 && x > e - it.fadeOut) v *= clamp((e - x) / it.fadeOut, 0, 1); return v; };
    const map = (x) => at + (x - t0);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = it.speed;
    const g = ctx.createGain(); src.connect(g); g.connect(dest);
    g.gain.setValueAtTime(env(from), map(from));
    for (const x of [s + it.fadeIn, e - it.fadeOut, e].filter((x) => x > from + 1e-3 && x <= e + 1e-6).sort((a, b) => a - b)) g.gain.linearRampToValueAtTime(env(x), map(x));
    src.start(map(from), off, Math.max(0.01, (e - from) * it.speed));
    nodes.push(src);
  }
  return nodes;
}
function stopAudio() { for (const n of voices) { try { n.stop(); n.disconnect(); } catch {} } voices = []; }
function startAudio(t0) {
  stopAudio(); const ctx = ac(), at = ctx.currentTime + 0.08; if (silent) return at;
  const items = audioItems(), dest = mayClip(items) ? (master ||= makeMaster(ctx)) : ctx.destination;
  for (const it of items) { const r = S.media.get(it.mid); if (r && !r._ab && !r._abP) getAudioBuffer(r).then((b) => { if (b) bus.emit('media', r.id); }); } // al terminar, el sonido se incorpora solo
  voices = schedule(ctx, dest, items, t0, projDur(), at, (mid) => S.media.get(mid)?._ab || null);
  return at;
}
let restartT = 0;
function restartAudioSoon() { clearTimeout(restartT); restartT = setTimeout(() => { if (S.playing) { const t = S.t; clock = { t0: t, at: startAudio(t), p0: performance.now() }; } }, 120); }

// ---------- transporte ----------
let frames = 0, lastTs = 0, winT = 0;
let silent = false; // reproducir sin sonido (mientras se graba la voz)
export function play(mute = false) {
  if (!S.project) return; const T = projDur(); if (T <= 0) return;
  silent = mute === true; if (silent) ac().resume().catch(() => {}); else unlockAudio(); scrubbing = sliding = false; PV.peek = null;
  if (S.t >= T - 0.05) S.t = 0;
  S.playing = true; clock = { t0: S.t, at: startAudio(S.t), p0: performance.now() }; lastTs = frames = fpsBefore = 0; dirty = true;
  if (PV.q < 1) resizePreview();
  syncVideos(S.t, true); bus.emit('play'); if (!raf) raf = requestAnimationFrame(loop);
}
export function pause() {
  if (!S.playing) return; S.playing = false; stopAudio();
  for (const v of els.values()) if (!v.paused) v.pause();
  syncVideos(viewT(), false); bus.emit('play'); if (PV.q < 1) resizePreview(); requestDraw();
}
export const toggle = () => (S.playing ? pause() : play());
let scrubbing = false, sliding = false, settleT = 0, scrubT = 0, scrubAt = 0; // sliding: el dedo mueve la línea de tiempo; scrubbing: además, muy rápido
export function seek(t, scrub = false) {
  if (!S.project) return; S.t = clamp(t, 0, projDur()); PV.peek = null;
  if (scrub) { // arrastrando rápido: se salta a fotogramas clave y se afina al soltar
    const n = performance.now(); scrubbing = Math.abs(S.t - scrubT) / Math.max(1, n - scrubAt) > 0.004; scrubT = S.t; scrubAt = n;
    sliding = true; clearTimeout(settleT); settleT = setTimeout(() => { sliding = false; if (S.playing) return; if (scrubbing) { scrubbing = false; syncVideos(viewT(), false); } requestDraw(); }, 110);
  } else scrubbing = sliding = false;
  bus.emit('time');
  if (S.playing) { clock = { t0: S.t, at: startAudio(S.t), p0: performance.now() }; syncVideos(S.t, true); }
  else syncVideos(viewT(), false);
  // al deslizar solo se redibuja si cambia lo que se ve; cuando el vídeo entrega el fotograma nuevo, avisa él
  const st = frameState(viewT()); if (!scrub || st.dyn || stuck || st.key !== lastKey) requestDraw(); lastKey = st.key;
}
// El tiempo lo marca el sonido. Mientras arranca (en iPhone tarda un poco la primera vez) se espera en el sitio;
// si no llega a arrancar, se sigue con el reloj del sistema y el sonido se incorpora cuando pueda.
function now() {
  const ctx = ac(), n = performance.now();
  if (!clock.free) {
    if (ctx.state === 'running') return clock.t0 + Math.max(0, ctx.currentTime - clock.at);
    if (n - clock.p0 < 700) return clock.t0;
    clock.free = true; clock.p0 = n;
  }
  const t = clock.t0 + (n - clock.p0) / 1000;
  if (ctx.state === 'running') clock = { t0: t, at: startAudio(t), p0: n };
  return t;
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
  let need = false;
  if (S.playing) {
    const T = projDur(); let t = now(); adapt(ts || performance.now());
    if (t >= T) { t = T; S.t = T; pause(); need = true; }
    const L = layoutMain(); S.t = t; if (S.playing) syncVideos(t, true, L); bus.emit('time');
    const st = frameState(viewT(), L); if (st.dyn || st.key !== lastKey || (st.vids.length && (fresh || stuck || !HAS_FCB))) need = true; lastKey = st.key;
  }
  if (need || dirty) { dirty = fresh = false; drawFrame(PV.ctx, PV.W, PV.H, viewT(), previewSource); bus.emit('drawn'); }
  if (S.playing && !raf) raf = requestAnimationFrame(loop);
}
