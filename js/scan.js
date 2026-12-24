// Lo pesado de abrir archivos: datos, sonido y miniaturas de un vídeo, fotos grandes, etiquetas de una canción. Trabaja en un hilo aparte
// (scan.worker.js), así la pantalla sigue respondiendo; si el navegador no deja, lo hace la propia página con este mismo código.
const MB_URL = '../vendor/mediabunny.min.mjs'; // Mediabunny: lectura y escritura de MP4 con WebCodecs
let mbP = null, loaded = false;
export const loadMB = () => (mbP ||= import(MB_URL).then((m) => { loaded = true; return m; }, (e) => { mbP = null; throw e; })); // si falla (sin red), se reintenta la próxima vez
export const ready = () => loaded;
const open = async (blob) => { const MB = await loadMB(); return [MB, new MB.Input({ source: new MB.BlobSource(blob), formats: MB.ALL_FORMATS })]; };
const paper = (w, h) => (typeof document === 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const bytes = async (c, type, q) => (await (c.convertToBlob ? c.convertToBlob({ type, quality: q }) : new Promise((r) => c.toBlob(r, type, q)))).arrayBuffer();
const pen = (c) => { const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; return x; };
export const warm = () => loadMB().then(() => true);

// ---------- vídeo ----------
export async function info(blob) {
  const [, input] = await open(blob);
  try {
    const vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack(); if (!vt) return { audio: !!at };
    const r = { video: true, audio: !!at, w: vt.displayWidth, h: vt.displayHeight, codec: vt.codec || '', dur: await input.computeDuration() };
    r.hdr = await vt.hasHighDynamicRange().catch(() => undefined); r.decodable = await vt.canDecode().catch(() => false);
    r.fps = await vt.computeFrameRateMetrics().then((f) => Math.round(f.bestGuessFrameRate * 100) / 100, () => undefined); return r;
  } finally { input.dispose?.(); }
}
// todo el sonido, ya descodificado, y su forma de onda. { none } si no tiene; null si aquí no se puede descodificar
export async function sound(blob) {
  const [MB, input] = await open(blob);
  try {
    const at = await input.getPrimaryAudioTrack(); if (!at) return { none: true }; if (!(await at.canDecode())) return null;
    const D = await at.computeDuration(); let out = null, rate = 0, len = 0;
    for await (const s of new MB.AudioSampleSink(at).samples()) {
      if (!out) { rate = s.sampleRate; len = Math.max(1, Math.ceil(D * rate) + 1); out = Array.from({ length: Math.min(2, s.numberOfChannels) }, () => new Float32Array(len)); }
      const p = Math.round(s.timestamp * rate), skip = Math.max(0, -p), to = p + skip, n = Math.min(s.numberOfFrames - skip, len - to); // lo anterior al cero no se oye
      if (n > 0) out.forEach((d, c) => s.copyTo(d.subarray(to, to + n), { planeIndex: Math.min(c, s.numberOfChannels - 1), format: 'f32-planar', frameOffset: skip, frameCount: n }));
      s.close();
    }
    return out && { rate, planes: out, peaks: peaks(out[0], out[1] || out[0], rate) };
  } finally { input.dispose?.(); }
}
const PER = 50; // valores por segundo de la forma de onda, de 0 a 1
export function loud(L, R, rate, out, i, end) { // rellena los valores `i` a `end`
  const step = rate / PER; for (; i < end; i++) { let m = 0; const b = Math.min(L.length, Math.floor((i + 1) * step)); for (let j = Math.floor(i * step); j < b; j += 4) { const v = Math.abs(L[j]) + Math.abs(R[j]); if (v > m) m = v; } out[i] = m; }
}
export const shape = (n, rate) => new Float32Array(Math.ceil((n / rate) * PER));
export function level(out) { let max = 0.001; for (const v of out) if (v > max) max = v; for (let i = 0; i < out.length; i++) out[i] = Math.min(1, out[i] / max); return out; }
const peaks = (L, R, rate) => { const out = shape(L.length, rate); loud(L, R, rate, out, 0, out.length); return level(out); };
// Miniaturas en una sola lámina de 8 columnas: { w, h, cols, t (instante de cada una), jpg }. `show` recibe la lámina a medio hacer
const TH = 120, COLS = 8;
export async function strip(blob, dur, show = () => {}) {
  const [MB, input] = await open(blob);
  try {
    const vt = await input.getPrimaryVideoTrack(), n = Math.max(4, Math.min(40, Math.ceil(dur / 1.2))), times = Array.from({ length: n }, (_, i) => (dur * (i + 0.5)) / n);
    let at = times; // con fotogramas clave cercanos basta con descodificar esos: uno por miniatura en vez de decenas
    try {
      const ks = new MB.EncodedPacketSink(vt), keys = new Set(); for (const t of times) { const k = await ks.getKeyPacket(t, { metadataOnly: true }); if (k) keys.add(k.timestamp); }
      if (keys.size >= Math.min(n, Math.max(2, dur / 5))) at = [...keys].sort((a, b) => a - b);
    } catch {}
    const w = Math.max(16, Math.min(480, Math.round((TH * vt.displayWidth) / vt.displayHeight))), c = paper(w * Math.min(COLS, at.length), TH * Math.ceil(at.length / COLS)), x = pen(c), out = { w, h: TH, cols: COLS, t: [] }; let i = 0;
    for await (const s of new MB.VideoSampleSink(vt).samplesAtTimestamps(at)) {
      if (s) { const k = out.t.length; s.draw(x, (k % COLS) * w, Math.floor(k / COLS) * TH, w, TH); s.close(); out.t.push(at[i]); }
      if (++i === 1 || (i % 8 === 0 && i < at.length)) await show({ ...out, t: out.t.slice(), im: await copy(c) });
    }
    if (!out.t.length) throw new Error('sin imágenes'); return { ...out, im: await copy(c), jpg: await bytes(c, 'image/jpeg', 0.72) };
  } finally { input.dispose?.(); }
}
const copy = (c) => (typeof document === 'undefined' ? createImageBitmap(c) : c);

// ---------- fotos ----------
// a la medida `side` (lado mayor) y, si se pide, con su miniatura. La foto se entrega en cuanto está, sin esperar a la miniatura
export async function photo(blob, side, thumb, show) {
  const src = await createImageBitmap(blob);
  const fit = (s, m) => { const r = Math.min(1, m / Math.max(s.width, s.height)), c = paper(Math.max(1, Math.round(s.width * r)), Math.max(1, Math.round(s.height * r))); pen(c).drawImage(s, 0, 0, c.width, c.height); return c; };
  const big = side ? fit(src, side) : null, small = thumb ? fit(big || src, thumb) : null; src.close();
  if (big) show({ im: big.transferToImageBitmap() }); return { sheet: small && (await mini(small, blob.type)) };
}
export async function mini(c, type) {
  let opaque = /jpe?g|heic|heif/i.test(type);
  if (!opaque) { opaque = true; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { opaque = false; break; } }
  const jpg = await bytes(c, opaque ? 'image/jpeg' : 'image/png', 0.8); return { w: c.width, h: c.height, cols: 1, t: [0], opaque, jpg, im: c.transferToImageBitmap ? c.transferToImageBitmap() : c };
}

// ---------- canciones ----------
// título, artista, duración y portada de un archivo de música
export async function tags(blob) {
  const [, input] = await open(blob);
  try {
    const g = await input.getMetadataTags(), dur = await input.computeDuration(), im = g.images?.find((i) => i.kind === 'coverFront') || g.images?.[0];
    return { title: (g.title || '').trim(), artist: (g.artist || g.albumArtist || '').trim(), dur, cover: im ? new Blob([im.data], { type: im.mimeType || 'image/jpeg' }) : null };
  } finally { input.dispose?.(); }
}
// solo el sonido de un vídeo, sin recomprimirlo, como archivo .m4a
export async function soundOnly(blob) {
  const [MB, input] = await open(blob);
  try {
    if (!(await input.getPrimaryAudioTrack())) throw new Error('este vídeo no tiene sonido');
    const target = new MB.BufferTarget(), output = new MB.Output({ format: new MB.Mp4OutputFormat(), target }), c = await MB.Conversion.init({ input, output, tracks: 'primary', video: { discard: true }, showWarnings: false });
    if (!c.isValid) throw new Error('no se puede sacar el sonido de este vídeo'); await c.execute(); return target.buffer;
  } finally { input.dispose?.(); }
}
// portada en dos medidas: pequeña para la lista y grande para el sticker
export async function covers(blob) {
  const b = await createImageBitmap(blob), sq = async (n) => { const k = Math.min(n, b.width, b.height), m = Math.min(b.width, b.height), c = paper(k, k); pen(c).drawImage(b, (b.width - m) / 2, (b.height - m) / 2, m, m, 0, 0, k, k); return bytes(c, 'image/jpeg', 0.8); };
  const small = new Uint8Array(await sq(160)), big = await sq(600); b.close(); let s = ''; for (const v of small) s += String.fromCharCode(v); return { thumb: 'data:image/jpeg;base64,' + btoa(s), big };
}
// ¿En qué segundo de la canción entera `B` empieza el trozo `A`? Los dos en mono y a la misma frecuencia de muestreo. Se comparan los golpes de
// cada zona de graves a agudos, que no dependen del volumen ni del formato del archivo, y luego se afina con la propia onda
export function locate(A, B, rate) {
  const HOP = Math.round(rate / 50), N = 512, M = 12, a = beats(A), b = beats(B), n = a.length / M, m = b.length / M; if (n < 100 || m < n) return null;
  let na = 0; for (const v of a) na += v * v; if (!na) return null;
  const E = new Float64Array(m + 1); for (let i = 0; i < m; i++) { let s = 0; for (let k = i * M, z = k + M; k < z; k++) s += b[k] * b[k]; E[i + 1] = E[i] + s; }
  let best = 0, at = 0; for (let o = 0; o <= m - n; o++) { let s = 0; for (let i = 0, j = o * M; i < a.length; i++, j++) s += a[i] * b[j]; s /= Math.sqrt(na * (E[o + n] - E[o])) || 1; if (s > best) { best = s; at = o; } }
  if (best < 0.3) return null;
  const from = Math.floor(A.length * 0.3), len = Math.min(A.length - from, rate * 5); let top = 0, fine = 0; // ±1,5 golpes alrededor, muestra a muestra
  for (let d = -Math.round(HOP * 1.5); d <= HOP * 1.5; d++) { const o = at * HOP + d + from; if (o < 0 || o + len > B.length) continue; let s = 0; for (let i = 0; i < len; i++) s += A[from + i] * B[o + i]; s = Math.abs(s); if (s > top) { top = s; fine = d; } }
  return { at: Math.max(0, (at * HOP + fine) / rate), score: best };

  function beats(x) {
    const n = Math.max(0, Math.floor((x.length - N) / HOP) + 1), out = new Float32Array(n * M), re = new Float32Array(N), im = new Float32Array(N), win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)), was = new Float32Array(M);
    const lo = 90, hi = rate * 0.45, edge = Array.from({ length: M + 1 }, (_, i) => Math.round((lo * Math.pow(hi / lo, i / M) * N) / rate)); for (let i = 1; i <= M; i++) edge[i] = Math.max(edge[i], edge[i - 1] + 1);
    for (let f = 0; f < n; f++) {
      for (let i = 0; i < N; i++) { re[i] = x[f * HOP + i] * win[i]; im[i] = 0; } fft(re, im);
      for (let k = 0; k < M; k++) { let e = 1e-7; for (let i = edge[k]; i < edge[k + 1]; i++) e += re[i] * re[i] + im[i] * im[i]; const v = Math.log(e); out[f * M + k] = f ? Math.max(-2, Math.min(3, v - was[k])) : 0; was[k] = v; }
    }
    return out;
  }
}
const TW = new Map(); // senos y cosenos ya calculados, por tamaño
function fft(re, im) {
  const n = re.length; let t = TW.get(n); if (!t) TW.set(n, (t = { c: Float32Array.from({ length: n / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / n)), s: Float32Array.from({ length: n / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / n)) }));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let q = re[i]; re[i] = re[j]; re[j] = q; q = im[i]; im[i] = im[j]; im[j] = q; } }
  for (let len = 2; len <= n; len <<= 1) for (let k = 0, h = len >> 1, st = n / len; k < h; k++) {
    const c = t.c[k * st], s = t.s[k * st]; for (let i = k; i < n; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; }
  }
}
