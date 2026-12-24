// Todo lo que suena: la mezcla del montaje, el selector de canción y la salida por el altavoz.
//
// Hay dos salidas. En iPhone, iPad y Safari el sonido se prepara en un WAV y lo pone un <audio> normal, porque Web Audio ahí no es de
// fiar: calla con el iPhone en silencio y, tras un rato abierto o al volver de segundo plano, puede quedarse mudo para siempre aunque
// su reloj siga avanzando (el altavoz lee de un depósito de 2 s y, si se retrasa más, ya no encuentra nada que leer).
// En los demás navegadores suena con Web Audio, que arranca al instante, y se duerme cuando no hace falta.
import { S, layoutMain, projDur, ovDur, clamp } from './core.js';

export const WEBKIT = /Apple/.test(navigator.vendor || '');
export const RATE = 48000;
const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let files = WEBKIT && typeof Audio === 'function'; // ¿se usa la salida por <audio>?

export function audioMode(type) { try { if (navigator.audioSession) { navigator.audioSession.type = type; return true; } } catch {} return false; }
export const decode = (bytes) => new Promise((res, rej) => { const p = new Off(2, 1, RATE).decodeAudioData(bytes, res, rej); p?.then?.(res, rej); }); // sin abrir el altavoz

// ---------- Web Audio ----------
let ctx = null, rest = 0;
export function ac() { return (ctx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })); }
function wake() {
  clearTimeout(rest); if (WEBKIT && ctx && !voice) { ctx.close().catch(() => {}); ctx = null; } // ahí, uno nuevo cada vez: no llega a quedarse mudo
  const c = ac(); if (c.state !== 'running') c.resume().catch(() => {}); return c;
}
const sleepSoon = () => { clearTimeout(rest); rest = setTimeout(() => { if (!voice && ctx?.state === 'running') ctx.suspend().catch(() => {}); }, 4000); };

// ---------- <audio> ----------
let out = null, free = false, urls = []; // free: ya ha sonado con un toque tuyo; desde entonces el iPhone deja que suene cuando haga falta
function wav(pcm, from = 0, to = pcm.data.length) { // de muestras a un archivo WAV
  const n = to - from, v = new DataView(new ArrayBuffer(44)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, pcm.rate, true);
  v.setUint32(28, pcm.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  return URL.createObjectURL(new Blob([v, pcm.data.subarray(from, to)], { type: 'audio/wav' }));
}
const fill = (d, j, L, R, i, end) => { for (; i < end; i++) { const l = L[i], r = R[i]; d[j++] = l >= 1 ? 32767 : l <= -1 ? -32768 : l * 32767; d[j++] = r >= 1 ? 32767 : r <= -1 ? -32768 : r * 32767; } };
const sides = (buf) => [buf.getChannelData(0), buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0)];
export function toPcm(buf, a = 0, b = buf.duration) { // de coma flotante a 16 bits, con los dos canales entrelazados
  const i0 = Math.max(0, Math.floor(a * buf.sampleRate)), n = Math.max(0, Math.min(buf.length, Math.ceil(b * buf.sampleRate)) - i0), d = new Int16Array(n * 2); fill(d, 0, ...sides(buf), i0, i0 + n);
  return { a: i0 / buf.sampleRate, b: (i0 + n) / buf.sampleRate, data: d, rate: buf.sampleRate };
}
async function toPcmCalm(buf, hurry) { // lo mismo por partes, para no trabar la pantalla. hurry: ya se está esperando
  const n = buf.length, d = new Int16Array(n * 2), [L, R] = sides(buf), step = buf.sampleRate * 6; for (let i = 0; i < n; i += step) { fill(d, i * 2, L, R, i, Math.min(n, i + step)); if (i + step < n && !hurry()) await pause(); }
  return { a: 0, b: buf.duration, data: d, rate: buf.sampleRate };
}
let hush = null;
export const hushUrl = () => (hush ||= wav({ data: new Int16Array(2 * 2400), rate: RATE })); // 50 ms de silencio, para conseguir el permiso con el toque
function speaker() {
  if (out) return out; const o = (out = new Audio()); o.preload = 'auto'; o.disableRemotePlayback = true; // un altavoz por AirPlay no puede leer un archivo que solo está aquí
  const mine = () => out === o && voice?.w && o.src === voice.w.url;
  o.addEventListener('ended', () => { const v = voice; if (!mine() || !v.on) return; if (v.w.b < v.b - 0.06) cue(v, v.w.b); else finish(v); });
  o.addEventListener('pause', () => { const v = voice; if (mine() && v.on && o.paused && !o.ended) { voice = null; clearTimeout(v.timer); v.onstop?.(); } }); // lo ha parado el sistema: una llamada, los auriculares, la pantalla de bloqueo…
  o.addEventListener('play', () => { if (out === o && !voice && o.src !== hush) o.pause(); }); // ni la pantalla de bloqueo ni los auriculares lo ponen a sonar por su cuenta
  o.addEventListener('error', () => mine() && fail(voice, voice.n));
  return o;
}
function load(w) { // solo se guardan los dos últimos archivos
  const o = speaker(); urls.push(w.url); while (urls.length > 2) URL.revokeObjectURL(urls.shift()); o.src = w.url; o._w = w; return w;
}
const pack = (pcm, t, end = pcm.b) => { // un archivo de `t` a `end`
  const at = (x) => clamp(Math.round((x - pcm.a) * pcm.rate), 0, pcm.data.length / 2), i = at(t), j = at(end); return { pcm, a: pcm.a + i / pcm.rate, b: pcm.a + j / pcm.rate, url: wav(pcm, i * 2, j * 2) };
};
// ¿el archivo cargado está ya parado en `t` y llega hasta `end`? Entonces basta con darle a reproducir. Si no, se carga otro que empiece justo ahí: es más seguro que saltar dentro de él
const there = (pcm, t, end = pcm.b) => out?._w?.pcm === pcm && out._w.b > Math.min(end, pcm.b) - 0.02 && out.readyState >= 1 && !out.error && !out.ended && !out.seeking && Math.abs(out._w.a + out.currentTime - t) < 0.06;
// Pone a sonar el tramo de `v` que empieza en `t`
function cue(v, t) {
  const n = (v.n = (v.n || 0) + 1), miss = () => fail(v, n); v.c = t; v.on = false; v.w = null;
  const go = (pcm) => {
    if (voice !== v || v.n !== n) return; const o = speaker(); let x = 0;
    if (there(pcm, t, v.b)) { v.w = o._w; x = o.currentTime; } else v.w = load(pack(pcm, t, v.b));
    v.t0 = performance.now(); v.x = x; v.next = false;
    o.play().then(() => { free = true; }, (e) => { if (voice !== v || v.n !== n || e.name === 'AbortError') return; if (e.name === 'NotAllowedError') { free = false; voice = null; if (v.tries > 2 && ++sulks > 1) files = false; v.onfail?.(); } else miss(); }); // hace falta otro toque
    look(v, n);
  };
  const p = v.tape.pcm(t, v.b); p?.then ? p.then((q) => (q ? go(q) : miss()), miss) : go(p);
}
function look(v, n) { // empieza de verdad cuando el tiempo se mueve
  if (voice !== v || v.n !== n) return; const o = out, q = performance.now();
  if (!o.paused && !o.seeking && o.currentTime > v.x + 5e-4) { lag = lag * 0.6 + Math.min(400, q - v.t0) * 0.4; v.on = true; v.seen = 0; v.seenAt = q; v.onstart?.(); return watch(v); }
  if (q - v.t0 > 3000) return fail(v, n); requestAnimationFrame(() => look(v, n));
}
let lag = 90, sulks = 0; // lo que tarda en sonar desde que se le pide (ms)
// Si no arranca o se atasca: dos intentos más con el mismo <audio>, que ya tiene tu permiso para sonar; luego, uno nuevo; y, si tampoco, Web Audio
function fail(v, n) {
  if (voice !== v || v.n !== n) return; const o = out, k = (v.tries = (v.tries || 0) + 1); console.warn('salida de sonido', o?.error?.message || 'no arranca', k); if (o) o._w = null;
  if (k > 2) { out = null; free = false; try { o?.pause(); o?.removeAttribute('src'); } catch {} }
  if (k < 4) return cue(v, v.c); files = false; v.n++; v.on = false; v.w = null; v.a = v.c; live(v);
}

// ---------- reproducir un trozo ----------
// tape: algo que suena; `pcm(t)` da sus muestras desde t (o una promesa) y `nodes(ctx, a, b, at)` lo programa en Web Audio
let voice = null; // solo suena una cosa a la vez
export const canPlay = () => (files ? free : ctx?.state === 'running');
// se llama en cada toque que vaya a sonar: es lo que pide el navegador para dejar que suene
export function unlockAudio() {
  audioMode('playback'); if (!files) return wake(); if (free) return;
  const o = speaker(); o._w = null; o.src = hushUrl(); o.play().then(() => { free = true; }, () => {});
}
export function start(tape, a, b, { onstart, onend, onstop, onfail } = {}) {
  stop(); const v = (voice = { tape, a, b, c: a, n: 0, onstart, onend, onstop, onfail, on: false, w: null, timer: 0, at: 0, nodes: null });
  if (files) cue(v, a); else live(v); return v;
}
const heard = (c) => c.currentTime - Math.min(0.5, c.outputLatency || 0); // instante del contexto que ya ha llegado al altavoz
function live(v) {
  const c = wake(); v.at = c.currentTime + 0.06; v.nodes = v.tape.nodes(c, v.a, v.b, v.at);
  const on = () => { if (voice !== v) return; if (c.state !== 'running' || heard(c) < v.at) return requestAnimationFrame(on); v.on = true; v.onstart?.(); watch(v); }; on();
}
// instante que se está oyendo, o null si aún no ha empezado
export function timeOf(v) {
  if (!v || voice !== v || !v.on) return null;
  return v.nodes ? clamp(v.a + heard(ctx) - v.at, v.a, v.b) : clamp(v.w.a + out.currentTime, v.a, v.b);
}
function watch(v) { // avisa al llegar al final del trozo
  clearTimeout(v.timer); if (voice !== v || !v.on) return; const t = timeOf(v) ?? v.a, left = v.b - t, q = performance.now();
  if (v.w) {
    if (t > v.seen + 1e-3) { v.seen = t; v.seenAt = q; if (t - v.c > 5) v.tries = 0; } else if (q - v.seenAt > 1600 && left > 0.1) { v.c = t; return fail(v, v.n); } // se ha quedado parado sin avisar: se retoma ahí
    if (!v.next && v.w.b < v.b - 0.06 && v.w.b - t < 12) { v.next = true; v.tape.pcm(v.w.b, v.b)?.then?.(null, () => {}); } // el tramo siguiente se va preparando
  }
  if (left <= 0.012) return finish(v); v.timer = setTimeout(() => watch(v), clamp(left * 1000 - 6, 8, 400));
}
function finish(v) { if (voice !== v) return; voice = null; clearTimeout(v.timer); quiet(v); v.onend?.(); if (!voice && out && !v.nodes) out.pause(); }
const quiet = (v) => { for (const n of v.nodes || []) { try { n.stop(); n.disconnect(); } catch {} } if (v.nodes) sleepSoon(); };
export function stop(v = voice) { if (!v || voice !== v) return; voice = null; clearTimeout(v.timer); quiet(v); if (!v.nodes && out) out.pause(); }
export const leadTime = () => (files ? lag / 1000 : 0.06); // para que lo que se cambia sobre la marcha entre a tiempo

// ---------- una canción ----------
export function songTape(ab) {
  const total = ab.duration; let pcm = null;
  return {
    pcm(t, b = t) { // solo el trozo que va a sonar y un poco más, así saltar a otra parte de una canción larga es inmediato; si es muy largo, por tramos
      const end = Math.min(total, Math.max(t + 12, Math.min(b, t + 100)) + 1); if (!pcm || t < pcm.a || pcm.b < Math.min(end, b + 0.5) - 0.01) pcm = toPcm(ab, Math.max(0, t - 1), end); return pcm;
    },
    nodes(c, a, b, at) { const s = c.createBufferSource(); s.buffer = ab; s.connect(c.destination); s.start(at, a, Math.max(0.01, b - a)); return [s]; },
  };
}

// ---------- el montaje ----------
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
  return items.filter((x) => S.media.get(x.mid)?.hasAudio !== false);
}
// ¿puede la mezcla pasarse de volumen? Con un solo sonido a la vez y sin subirlo, no: entonces suena tal cual, sin tocarlo
export function mayClip(items) {
  if (items.some((x) => x.vol > 1.001)) return true;
  const s = [...items].sort((a, b) => a.start - b.start); let end = -1;
  for (const x of s) { if (x.start < end - 1e-3) return true; end = Math.max(end, x.start + x.dur); }
  return false;
}
const masters = new WeakMap(), master = (c) => { if (!masters.has(c)) masters.set(c, makeMaster(c)); return masters.get(c); };
export function makeMaster(c, to = c.destination) { // limitador para Web Audio: solo actúa en los picos
  const comp = c.createDynamicsCompressor(), g = c.createGain();
  comp.threshold.value = -1.5; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.002; comp.release.value = 0.15;
  g.gain.value = Math.pow(10, (-1.425 * 0.6) / 20); // el compresor del navegador sube el volumen por su cuenta: se compensa
  comp.connect(g); g.connect(to); return comp;
}
// programa las fuentes de audio; `at` es el tiempo del contexto que corresponde a t0. `until`: hasta dónde hace falta
export function schedule(c, dest, items, t0, T, at, bufOf, until = T) {
  const nodes = [];
  for (const it of items) {
    const buf = bufOf(it.mid); if (!buf || it.start >= until) continue;
    const s = it.start, e = Math.min(it.start + it.dur, T); if (e <= t0 + 1e-3) continue;
    const from = Math.max(s, t0), off = it.in + (from - s) * it.speed;
    if (off >= buf.duration - 1e-3) continue;
    const env = (x) => { let v = it.vol; if (it.fadeIn > 0 && x < s + it.fadeIn) v *= clamp((x - s) / it.fadeIn, 0, 1); if (it.fadeOut > 0 && x > e - it.fadeOut) v *= clamp((e - x) / it.fadeOut, 0, 1); return v; };
    const map = (x) => at + (x - t0);
    const src = c.createBufferSource(); src.buffer = buf; src.playbackRate.value = it.speed;
    const g = c.createGain(); src.connect(g); g.connect(dest);
    g.gain.setValueAtTime(env(from), map(from));
    for (const x of [s + it.fadeIn, e - it.fadeOut, e].filter((x) => x > from + 1e-3 && x <= e + 1e-6).sort((a, b) => a - b)) g.gain.linearRampToValueAtTime(env(x), map(x));
    src.start(map(from), off, Math.max(0.01, (e - from) * it.speed));
    nodes.push(src);
  }
  return nodes;
}
// la mezcla de `a` a `b` ya hecha, igual que sonará en el vídeo exportado
export async function render(items, bufOf, a, b, T) {
  const off = new Off(2, Math.max(1, Math.ceil((b - a) * RATE)), RATE); schedule(off, off.destination, items, a, T, 0, bufOf, b);
  const buf = await new Promise((res, rej) => { off.oncomplete = (e) => res(e.renderedBuffer); const p = off.startRendering(); p?.then?.(res, rej); });
  return mayClip(items) ? await limit(buf) : buf;
}
// Si la suma de sonidos se pasa del máximo, baja solo esos picos (con 5 ms de antelación y suavemente). Si no, no toca nada
async function limit(buf, top = 0.985) {
  const n = buf.length, B = 48, m = Math.ceil(n / B), g = new Float32Array(m + 1).fill(1), w = g.slice(), nc = buf.numberOfChannels; let over = false; // por bloques de 1 ms
  for (let c = 0; c < nc; c++) for (let b = 0, i = 0, d = buf.getChannelData(c); b < m; b++) {
    const z = Math.min(n, i + B); let hi = 0, lo = 0; for (; i < z; i++) { const v = d[i]; if (v > hi) hi = v; else if (v < lo) lo = v; }
    const pk = Math.max(hi, -lo); if (pk > top) { over = true; if (top / pk < g[b]) g[b] = top / pk; }
    if (b % 8000 === 7999) await pause();
  }
  if (!over) return buf;
  for (let b = 0; b <= m; b++) if (g[b] < 1) for (let k = Math.max(0, b - 5); k <= Math.min(m, b + 1); k++) if (g[b] < w[k]) w[k] = g[b];
  for (let b = 1; b <= m; b++) w[b] = Math.min(w[b], w[b - 1] + (1 - w[b - 1]) * 0.012 + 1e-5); // recupera en unos 100 ms
  for (let b = m - 1; b >= 0; b--) w[b] = Math.min(w[b], w[b + 1] + 0.12); // y baja sin saltos
  for (let c = 0; c < nc; c++) for (let b = 0, d = buf.getChannelData(c); b < m; b++) {
    if (b % 8000 === 7999) await pause(); const a = w[b], s = (w[b + 1] - a) / B; if (a === 1 && s === 0) continue; for (let i = b * B, z = Math.min(n, i + B), k = 0; i < z; i++, k++) d[i] = clamp(d[i] * (a + s * k), -1, 1);
  }
  return buf;
}
const bufOf = (mid) => S.media.get(mid)?._ab || null;
const SPAN = 90; // los montajes largos se mezclan por tramos (s)
let mix = null, busy = null, itemsAt = []; const pause = () => new Promise((r) => setTimeout(r)); // reparte el trabajo para no trabar la pantalla
// lo que determina cómo suena el montaje: si no cambia, la mezcla preparada sigue valiendo
export function mixKey() { itemsAt = audioItems(); return itemsAt.map((x) => [x.mid, x.start.toFixed(4), x.dur.toFixed(4), x.in.toFixed(4), x.speed, x.vol, x.fadeIn, x.fadeOut, bufOf(x.mid) ? 1 : 0].join()).join('|') + '#' + projDur().toFixed(4); }
export const mixTape = {
  pcm(t) {
    const key = mixKey(), T = projDur(), fits = (m) => m && m.key === key && t >= m.pcm.a - 1e-3 && (t < m.pcm.b - 0.05 || m.pcm.b >= T - 0.05);
    if (fits(mix)) return mix.pcm; if (busy?.key === key && t >= busy.a && t < busy.b - 0.05) return busy.p;
    const a = T <= SPAN * 1.4 || t < SPAN / 2 ? 0 : Math.max(0, t - 3), b = T <= SPAN * 1.4 ? T : Math.min(T, a + SPAN), job = (busy = { key, a, b });
    job.p = render(itemsAt, bufOf, a, b, T).then(async (buf) => { const pcm = await toPcmCalm(buf, () => S.playing); pcm.a += a; pcm.b += a; if (busy === job) { mix = { key, pcm }; busy = null; } return pcm; });
    job.p.catch(() => busy === job && (busy = null)); return job.p;
  },
  nodes(c, a, b, at) { const items = audioItems(); return schedule(c, mayClip(items) ? master(c) : c.destination, items, a, b, at, bufOf); },
};
export const hasSound = () => audioItems().length > 0;
let prepT = 0;
export function prepareMix(ms = 350) { // con la app en reposo, la mezcla se deja hecha y cargada desde el cabezal: al darle a reproducir suena al momento
  if (!files) return; clearTimeout(prepT); prepT = setTimeout(async () => {
    const idle = () => S.project && !S.playing && !S.grab && !voice, at = () => (S.t >= projDur() - 0.05 ? 0 : S.t); if (!idle() || !audioItems().some((x) => bufOf(x.mid))) return;
    try { const pcm = await mixTape.pcm(at()); await pause(); const t = at(); if (idle() && mix?.pcm === pcm && free && t >= pcm.a && t < pcm.b - 0.1 && !there(pcm, t)) load(pack(pcm, t)); } catch {}
  }, ms);
}
export function dropMix() { clearTimeout(prepT); stop(); mix = busy = null; if (out) { out.src = hushUrl(); out._w = null; } for (const u of urls) URL.revokeObjectURL(u); urls = []; }
export const _test = { get files() { return files; }, get out() { return out; }, get voice() { return voice; }, get ctx() { return ctx; } };
