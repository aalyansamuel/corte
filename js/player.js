// Reproducción de la vista previa: sincroniza <video> ocultos, programa el audio con Web Audio y dibuja el canvas.
import { S, bus, ac, unlockAudio, layoutMain, projDur, ovDur, clamp, RATIOS } from './core.js';
import { drawFrame, visualsAt } from './render.js';
import { getAudioBuffer, imageNow, warmImage } from './media.js';

export const PV = { canvas: null, ctx: null, W: 0, H: 0 };
const els = new Map(); // clipId -> <video>
let raf = 0, dirty = false, clock = null, voices = [], master = null;

export function initPlayer() {
  PV.canvas = document.getElementById('pv'); PV.ctx = PV.canvas.getContext('2d', { alpha: false });
  new ResizeObserver(() => resizePreview()).observe(document.getElementById('stage'));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => requestDraw());
  bus.on('change', () => { syncVideos(S.t, S.playing); requestDraw(); if (S.playing) restartAudioSoon(); });
  bus.on('media', () => { requestDraw(); if (S.playing) restartAudioSoon(); });
}
export function resizePreview() {
  const st = document.getElementById('stage'); if (!S.project || !st.clientWidth) return;
  const [a, b] = RATIOS[S.project.ratio]; const pad = 12;
  const aw = st.clientWidth - pad * 2, ah = st.clientHeight - pad * 2;
  const s = Math.min(aw / a, ah / b), cw = Math.floor(a * s), ch = Math.floor(b * s);
  const dpr = Math.min(window.devicePixelRatio || 1, 3), k = Math.min(dpr, 1280 / Math.max(cw, ch));
  PV.canvas.style.width = cw + 'px'; PV.canvas.style.height = ch + 'px';
  PV.W = Math.round(cw * k); PV.H = Math.round(ch * k);
  if (PV.canvas.width !== PV.W || PV.canvas.height !== PV.H) { PV.canvas.width = PV.W; PV.canvas.height = PV.H; }
  requestDraw();
}

// ---------- fuente de fotogramas para la vista previa ----------
function el(c) {
  let v = els.get(c.id);
  const rec = S.media.get(c.mid); if (!rec) return null;
  if (!v || v._mid !== c.mid) {
    if (v) dropEl(c.id);
    v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v._mid = c.mid;
    v.src = rec.url; document.getElementById('vhost').append(v);
    v.addEventListener('seeked', () => { if (v._want != null && Math.abs(v.currentTime - v._want) > 0.03 && !S.playing) { const w = v._want; v._want = null; v.currentTime = w; } requestDraw(); });
    v.addEventListener('loadeddata', () => { requestDraw(); syncVideos(S.t, S.playing); });
    els.set(c.id, v);
  }
  return v;
}
function dropEl(id) { const v = els.get(id); if (!v) return; try { v.pause(); v.removeAttribute('src'); v.load(); } catch {} v.remove(); els.delete(id); }
function thumbFallback(c, srcT) {
  const rec = S.media.get(c.mid); const th = rec && rec.thumbImgs; if (!th || !th.length) return null;
  let best = th[0]; for (const x of th) if (Math.abs(x.t - srcT) < Math.abs(best.t - srcT)) best = x;
  return best.img.complete && best.img.naturalWidth ? { el: best.img, w: best.img.naturalWidth, h: best.img.naturalHeight } : null;
}
export const previewSource = {
  maxSide: 1280,
  still: (o) => !S.playing && S.sel && S.sel.id === o.id,
  frame(c) {
    if (c.kind === 'image') {
      const im = imageNow(c.mid, 1600);
      if (!im) { warmImage(c.mid, 1600).then(requestDraw).catch(() => {}); const rec = S.media.get(c.mid); const t = rec && rec.thumbImgs && rec.thumbImgs[0]; return t && t.img.naturalWidth ? { el: t.img, w: t.img.naturalWidth, h: t.img.naturalHeight } : null; }
      return { el: im, w: im.naturalWidth || im.width, h: im.naturalHeight || im.height };
    }
    const v = el(c);
    if (v && v.readyState >= 2 && v.videoWidth) return { el: v, w: v.videoWidth, h: v.videoHeight };
    return thumbFallback(c, c.in);
  },
  img(mid) { const im = imageNow(mid, 600); if (!im) warmImage(mid, 600).then(requestDraw).catch(() => {}); return im; },
};

export function syncVideos(t, playing) {
  if (!S.project) return;
  const L = layoutMain(), act = visualsAt(t, L), keep = new Set();
  for (const { c, srcT } of act) {
    if (c.kind !== 'video') continue; keep.add(c.id);
    const v = el(c); if (!v || v.readyState < 1) continue;
    if (playing) {
      if (Math.abs(v.playbackRate - c.speed) > 1e-3) v.playbackRate = c.speed;
      if (v.paused) { v.currentTime = srcT; v.play().catch(() => {}); }
      else if (Math.abs(v.currentTime - srcT) > 0.3) v.currentTime = srcT;
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - srcT) > 0.015) { if (v.seeking) v._want = srcT; else v.currentTime = srcT; }
    }
  }
  if (playing) { // precargar el siguiente clip
    for (const c of [...visualsAt(t + 0.6, L), ...visualsAt(t + 1.2, L)].map((x) => x.c)) {
      if (c.kind !== 'video' || keep.has(c.id)) continue; keep.add(c.id); const v = el(c);
      if (v && v.paused && v.readyState >= 1 && Math.abs(v.currentTime - c.in) > 0.05) v.currentTime = c.in;
    }
  }
  for (const [id, v] of els) if (!keep.has(id) && !v.paused) v.pause();
  if (els.size > 8) for (const id of [...els.keys()]) if (!keep.has(id)) dropEl(id);
}
export function dropAllVideos() { for (const id of [...els.keys()]) dropEl(id); }

// ---------- audio ----------
export function audioItems(p = S.project) {
  const L = layoutMain(p), items = [];
  L.forEach((e, k) => {
    const c = e.c; if (c.kind !== 'video' || c.mute || c.vol <= 0) return;
    const prevTr = k > 0 ? L[k - 1].tr : 0;
    items.push({ mid: c.mid, start: e.start, dur: e.d, in: c.in, speed: c.speed, vol: c.vol, fadeIn: Math.max(c.fadeIn || 0, prevTr), fadeOut: Math.max(c.fadeOut || 0, e.tr) });
  });
  for (const o of p.ovl) if (o.type === 'media' && o.kind === 'video' && !o.mute && o.vol > 0) items.push({ mid: o.mid, start: o.start, dur: ovDur(o), in: o.in, speed: o.speed, vol: o.vol, fadeIn: o.fadeIn || 0, fadeOut: o.fadeOut || 0 });
  for (const a of p.aud) if (a.vol > 0) items.push({ mid: a.mid, start: a.start, dur: a.dur, in: a.in, speed: a.speed || 1, vol: a.vol, fadeIn: a.fadeIn || 0, fadeOut: a.fadeOut || 0 });
  return items;
}
export function makeMaster(ctx) {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -1.5; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.15;
  comp.connect(ctx.destination); return comp;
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
  stopAudio(); const ctx = ac(); master ||= makeMaster(ctx);
  const items = audioItems();
  for (const it of items) getAudioBuffer(it.mid); // dispara la decodificación pendiente
  const at = ctx.currentTime + 0.08;
  voices = schedule(ctx, master, items, t0, projDur(), at, (mid) => S.media.get(mid)?._ab || null);
  return at;
}
let restartT = 0;
function restartAudioSoon() { clearTimeout(restartT); restartT = setTimeout(() => { if (S.playing) { const t = S.t; clock = { t0: t, at: startAudio(t), p0: performance.now() }; } }, 120); }

// ---------- transporte ----------
export function play() {
  if (!S.project) return; const T = projDur(); if (T <= 0) return;
  unlockAudio();
  if (S.t >= T - 0.05) S.t = 0;
  S.playing = true; clock = { t0: S.t, at: startAudio(S.t), p0: performance.now() };
  syncVideos(S.t, true); bus.emit('play'); loop();
}
export function pause() {
  if (!S.playing) return; S.playing = false; stopAudio();
  for (const v of els.values()) if (!v.paused) v.pause();
  syncVideos(S.t, false); bus.emit('play'); requestDraw();
}
export const toggle = () => (S.playing ? pause() : play());
export function seek(t) {
  S.t = clamp(t, 0, projDur()); bus.emit('time');
  if (S.playing) { clock = { t0: S.t, at: startAudio(S.t), p0: performance.now() }; syncVideos(S.t, true); }
  else syncVideos(S.t, false);
  requestDraw();
}
function now() {
  const ctx = ac();
  if (ctx.state === 'running') return clock.t0 + Math.max(0, ctx.currentTime - clock.at);
  return clock.t0 + (performance.now() - clock.p0) / 1000;
}
export function requestDraw() { dirty = true; if (!raf) raf = requestAnimationFrame(loop); }
function loop() {
  raf = 0;
  if (!S.project || !PV.ctx) return;
  if (S.playing) {
    const T = projDur(); let t = now();
    if (t >= T) { t = T; S.t = T; pause(); }
    S.t = t; syncVideos(t, S.playing); bus.emit('time');
  }
  if (S.playing || dirty) { dirty = false; drawFrame(PV.ctx, PV.W, PV.H, S.t, previewSource); bus.emit('drawn'); }
  if (S.playing) raf = requestAnimationFrame(loop);
}
