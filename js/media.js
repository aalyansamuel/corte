// Importación y análisis de medios: metadatos, miniaturas, audio decodificado y forma de onda.
import { S, uid, db, bus, ac, idle } from './core.js';

// Mediabunny (lectura y escritura de MP4 con WebCodecs). Se carga aparte para que la app arranque aunque falle.
const MB_URL = '../vendor/mediabunny.min.mjs';
export let MB = null;
let mbP = null;
export const loadMB = () => (mbP ||= import(MB_URL).then((m) => (MB = m)).catch((e) => { console.error('No se pudo cargar Mediabunny', e); mbP = null; return null; })); // si falla (sin red), se reintenta la próxima vez
const imgCache = new Map(); // «id:lado» -> promesa con ._v al terminar
const KIND = (f) => {
  const t = (f.type || '').toLowerCase(), n = (f.name || '').toLowerCase();
  if (t.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv|3gp)$/.test(n)) return 'video';
  if (t.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif|avif)$/.test(n)) return 'image';
  if (t.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus|caf|aiff?)$/.test(n)) return 'audio';
  return null;
};

const asImg = (c) => Object.assign(c, { naturalWidth: c.width, naturalHeight: c.height, complete: true }); // canvas con la forma de un <img>
function runtime(rec) {
  rec.url ||= URL.createObjectURL(rec.blob);
  rec.thumbImgs ||= (rec.thumbs || []).map((d) => { const i = new Image(); i.decoding = 'async'; i.onload = () => bus.emit('thumb'); i.src = d.url; return { t: d.t, img: i }; });
  return rec;
}
export async function loadMediaRecord(id) {
  if (S.media.has(id)) return S.media.get(id);
  const [rec, blob] = await Promise.all([db.get('media', id), db.get('blob', id)]); if (!rec) return null;
  rec.blob ||= blob instanceof ArrayBuffer ? new Blob([blob], { type: rec.type }) : blob; if (!rec.blob) return null;
  if (S.media.has(id)) return S.media.get(id);
  runtime(rec); S.media.set(id, rec); return rec;
}
// libera lo que ya no usa ningún proyecto abierto (audio decodificado, imágenes, URLs)
export function releaseMedia(keep = new Set()) {
  for (const [id, rec] of [...S.media]) {
    if (keep.has(id) || rec._saving) continue;
    if (rec.url) URL.revokeObjectURL(rec.url); rec._ab = rec._abP = rec.thumbImgs = null; S.media.delete(id);
  }
  for (const k of [...imgCache.keys()]) if (!S.media.has(k.split(':')[0])) freeImage(k);
}
let fullWarned = false;
// guarda en segundo plano y en orden: la edición no espera a que un vídeo de cientos de MB se copie al almacén
function persist(rec, withBlob = false) {
  const write = async () => {
    const { url, thumbImgs, _ab, _abP, _saving, _note, unsaved, blob, ...store } = rec;
    try {
      if (withBlob) try { await db.put('blob', blob, rec.id); } catch (e) { if (blob.size > 150e6) throw e; await db.put('blob', await blob.arrayBuffer(), rec.id); }
      await db.put('media', store);
    } catch (e) {
      console.warn('media no guardado', e); rec.unsaved = true;
      if (!fullWarned) { fullWarned = true; bus.emit('toast', 'No queda espacio en este navegador para guardar los archivos del proyecto: expórtalo antes de cerrar la app.', 8000); }
    }
  };
  const mine = (rec._saving = (rec._saving || Promise.resolve()).then(write).then(() => { if (rec._saving === mine) rec._saving = null; }));
  return mine;
}
export const addMeta = (rec, meta) => { rec.meta = { ...rec.meta, ...meta }; return persist(rec); };
// borra del almacén los archivos que ya no usa ningún proyecto (clips eliminados, importaciones descartadas)
export async function sweepMedia(inUse) {
  try {
    const keys = await db.keys('media'), blobs = await db.keys('blob'), keep = await inUse(); // en este orden: lo que se importe mientras tanto no se toca
    for (const k of [...keep]) { const art = (await db.get('media', k))?.meta?.artMid; if (art) keep.add(art); } // portadas de las canciones
    for (const k of new Set([...keys, ...blobs])) {
      if (S.project) return; if (keep.has(k) || S.media.has(k)) continue;
      const r = await db.get('media', k); if (r?.at && Date.now() - r.at < 600e3) continue;
      await db.del('media', k); await db.del('blob', k);
    }
  } catch (e) { console.warn(e); }
}
export const savingMedia = () => Promise.all([...S.media.values()].map((r) => r._saving));

// ---------- sondeo ----------
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
const openInput = (rec) => new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
async function probeVideo(rec) {
  let known = false;
  try {
    const input = openInput(rec), vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack();
    if (vt) {
      rec.w = vt.displayWidth; rec.h = vt.displayHeight; rec.codec = vt.codec || '';
      rec.dur = await input.computeDuration();
      try { rec.hdr = await vt.hasHighDynamicRange(); } catch {}
      try { const fr = await vt.computeFrameRateMetrics(); rec.fps = Math.round(fr.bestGuessFrameRate * 100) / 100; } catch {}
      try { rec.decodable = await vt.canDecode(); } catch { rec.decodable = false; }
      rec.hasAudio = !!at; rec.bitrate = rec.dur ? Math.round((rec.blob.size * 8) / rec.dur) : 0;
      known = !!(rec.w && rec.dur);
    } else if (at) { rec.kind = 'audio'; rec.hasAudio = true; } // un .mp4 o .mov que solo lleva sonido
    input.dispose?.();
    if (rec.kind === 'audio' || (known && rec.decodable)) return;
  } catch (e) { console.warn('mediabunny no pudo leer', e); }
  // el descodificador directo no puede con él: ¿lo abre el reproductor del navegador?
  const v = document.createElement('video'), why = 'formato de vídeo no compatible';
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = rec.url; document.getElementById('vhost').append(v);
  try {
    await withTimeout(new Promise((res, rej) => { v.onloadeddata = v.oncanplay = res; v.onloadedmetadata = () => setTimeout(res, 2500); v.onerror = () => rej(new Error(why)); }), 12000, why);
    if (!v.videoWidth) throw new Error(why);
    if (!known) { if (!isFinite(v.duration)) throw new Error('no se puede saber cuánto dura'); rec.w = v.videoWidth; rec.h = v.videoHeight; rec.dur = v.duration; rec.hasAudio = true; }
  } catch (e) {
    if (!known) throw e; rec.blind = true; // se conoce el archivo, pero este navegador no puede enseñar sus imágenes (HEVC en algunos ordenadores)
  } finally { rec.decodable = false; v.onerror = null; v.removeAttribute('src'); v.load(); v.remove(); }
}
const PREV = 1600; // lado mayor de las fotos en la vista previa
// una sola decodificación de la foto: de ella salen la copia de vista previa y la miniatura
async function probeImage(rec) {
  const img = await loadImgEl(rec.url); rec.w = img.naturalWidth; rec.h = img.naturalHeight; rec.dur = 0;
  const pv = shrink(img, rec.w, rec.h, PREV), key = rec.id + ':' + PREV, p = Promise.resolve(pv); p._v = pv; imgCache.set(key, p); trimImages();
  letGo(img); const th = thumbCanvas(pv, pv.width, pv.height);
  rec.opaque = !rec.meta?.cutOf && (/jpe?g|heic|heif/i.test(rec.type) || isOpaque(th));
  rec.thumbs = [{ t: 0, url: rec.opaque ? th.toDataURL('image/jpeg', 0.72) : th.toDataURL() }]; rec.thumbImgs = [{ t: 0, img: asImg(th) }];
}
function shrink(img, w, h, maxSide) {
  const r = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(h * r));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c;
}
function isOpaque(c) { try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return false; return true; } catch { return false; } }
const letGo = (img) => { img.onload = img.onerror = null; img.removeAttribute('src'); }; // la foto a tamaño completo (50 MB o más ya descodificada) no se queda en memoria
function loadImgEl(url) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('imagen no compatible')); i.src = url; });
}

// ---------- importación ----------
let askedPersist = false;
export async function importBlob(blob, { name, kind, src = 'file', meta = null } = {}) {
  kind ||= KIND({ type: blob.type, name: name || '' });
  if (!kind) throw new Error('tipo de archivo no compatible');
  const rec = { id: uid(), at: Date.now(), kind, name: name || (kind === 'audio' ? 'Audio' : kind === 'image' ? 'Foto' : 'Vídeo'), type: blob.type, size: blob.size, blob, src, meta, thumbs: [] };
  runtime(rec);
  try {
    if (kind === 'video') { await loadMB(); await probeVideo(rec); kind = rec.kind; }
    else if (kind === 'image') await probeImage(rec).catch((e) => { throw /\.hei[cf]$/i.test(name || '') || /hei[cf]/.test(blob.type) ? new Error('este navegador no abre fotos HEIC. Ábrela desde el iPhone o pásala a JPG') : e; });
    if (kind === 'audio') { const ab = await getAudioBuffer(rec); if (!ab) throw new Error('no se pudo leer el audio'); rec.dur = ab.duration; }
  } catch (e) { URL.revokeObjectURL(rec.url); throw e; }
  S.media.set(rec.id, rec);
  if (kind === 'audio') computePeaks(rec);
  persist(rec, true);
  if (kind === 'video') backgroundWork(rec);
  if (!askedPersist) { askedPersist = true; idle(() => { try { navigator.storage?.persist?.(); } catch {} }); }
  return rec;
}
// varias a la vez, manteniendo el orden; las fotos de dos en dos para no agotar la memoria del móvil
export async function importFiles(files) {
  const list = [...files], out = new Array(list.length); let next = 0;
  const lanes = list.some((f) => KIND(f) === 'image') ? 2 : 3;
  const run = async () => {
    while (next < list.length) {
      const i = next++, f = list[i];
      try { out[i] = await importBlob(f, { name: f.name }); }
      catch (e) { console.error(e); bus.emit('toast', `No se pudo importar ${f.name || 'el archivo'}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, run));
  if (out.some((r) => r?.blind)) bus.emit('toast', 'Este navegador no puede mostrar vídeos HEVC (el formato del iPhone). Puedes ponerle una canción y exportarlo con «Copia directa», o editarlo desde el iPhone.');
  return out.filter(Boolean);
}
async function backgroundWork(rec) {
  const audio = rec.hasAudio ? getAudioBuffer(rec).then(() => { computePeaks(rec); bus.emit('media', rec.id); }).catch((e) => console.warn(e)) : null;
  if (!rec.blind) try { await videoThumbs(rec); } catch (e) { console.warn(e); }
  bus.emit('media', rec.id); await audio; persist(rec);
}

// ---------- miniaturas ----------
const TH = 96;
function thumbCanvas(src, w, h) {
  const r = Math.min(1, TH * 1.6 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w * r)); c.height = Math.max(2, Math.round(h * r));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return asImg(c);
}
async function videoThumbs(rec) {
  const n = Math.max(4, Math.min(40, Math.ceil(rec.dur / 1.2)));
  const times = Array.from({ length: n }, (_, i) => (rec.dur * (i + 0.5)) / n);
  let out = [];
  const show = () => { rec.thumbImgs = out.slice(); bus.emit('media', rec.id); };
  if (rec.decodable) {
    try {
      const input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
      const vt = await input.getPrimaryVideoTrack();
      // con fotogramas clave cercanos basta con decodificar esos (uno por miniatura en vez de decenas)
      let at = times;
      try {
        const ks = new MB.EncodedPacketSink(vt), keys = new Set();
        for (const t of times) { const k = await ks.getKeyPacket(t, { metadataOnly: true }); if (k) keys.add(k.timestamp); }
        if (keys.size >= Math.min(n, rec.dur / 2.5)) at = [...keys].sort((a, b) => a - b);
      } catch {}
      const sink = new MB.CanvasSink(vt, { height: TH, poolSize: 1 }); let i = 0;
      for await (const wc of sink.canvasesAtTimestamps(at)) {
        if (wc) out.push({ t: at[i], img: thumbCanvas(wc.canvas, wc.canvas.width, wc.canvas.height) });
        if (++i === 1 || i % 8 === 0) show();
      }
      input.dispose?.();
    } catch (e) { console.warn('miniaturas con WebCodecs fallaron', e); out = []; }
  }
  if (!out.length) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = rec.url;
    document.getElementById('vhost').append(v);
    await withTimeout(new Promise((r, j) => { if (v.readyState >= 1) return r(); v.onloadedmetadata = r; v.onerror = () => j(new Error('sin miniaturas')); }), 10000, 'sin miniaturas').catch((e) => { v.remove(); throw e; });
    for (const t of times.slice(0, 16)) { await seekEl(v, t); out.push({ t, img: thumbCanvas(v, v.videoWidth, v.videoHeight) }); if (out.length % 4 === 1) show(); }
    v.removeAttribute('src'); v.load(); v.remove();
  }
  show(); rec.thumbs = out.map((d) => ({ t: d.t, url: d.img.toDataURL('image/jpeg', 0.72) }));
}
export function seekEl(v, t) {
  return new Promise((res) => {
    let done = false; const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', on); res(); };
    const on = () => { if (v.requestVideoFrameCallback) { v.requestVideoFrameCallback(() => fin()); setTimeout(fin, 120); } else fin(); };
    v.addEventListener('seeked', on); setTimeout(fin, 3000);
    if (Math.abs(v.currentTime - t) < 1e-3) { v.currentTime = t + 1e-3; } else v.currentTime = t;
  });
}

// ---------- audio ----------
export function getAudioBuffer(recOrId) {
  const rec = typeof recOrId === 'string' ? S.media.get(recOrId) : recOrId;
  if (!rec) return Promise.resolve(null);
  if (rec.kind === 'image' || (rec.kind === 'video' && rec.hasAudio === false)) return Promise.resolve(null);
  return (rec._abP ||= decodeAudio(rec).then((b) => (rec._ab = b)));
}
async function decodeAudio(rec) {
  if (rec.kind === 'video') {
    try {
      const input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
      const at = await input.getPrimaryAudioTrack();
      if (!at) { rec.hasAudio = false; return null; }
      if (await at.canDecode()) {
        const D = await at.computeDuration(); let out = null, sr = 0, chs = 1, len = 0;
        for await (const { buffer, timestamp } of new MB.AudioBufferSink(at).buffers()) {
          if (!out) { sr = buffer.sampleRate; chs = Math.min(2, buffer.numberOfChannels); len = Math.max(1, Math.ceil(D * sr) + 1); out = new AudioBuffer({ length: len, numberOfChannels: chs, sampleRate: sr }); }
          const off = Math.max(0, Math.round(timestamp * sr)), room = len - off; if (room <= 0) continue;
          for (let c = 0; c < chs; c++) { const data = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)); out.copyToChannel(room < data.length ? data.subarray(0, room) : data, c, off); }
        }
        if (out) { input.dispose?.(); return out; }
      }
      input.dispose?.();
    } catch (e) { console.warn('audio con WebCodecs falló', e); }
    if (rec.blob.size > 450e6) return null;
  }
  try {
    const buf = await rec.blob.arrayBuffer();
    return await new Promise((res, rej) => { const p = ac().decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
  } catch (e) { console.warn('decodeAudioData falló', e); if (rec.kind === 'video') rec.hasAudio = false; return null; }
}
export function computePeaks(rec) {
  const ab = rec._ab; if (!ab) return;
  const per = 50, n = Math.ceil(ab.duration * per), out = new Float32Array(n), step = ab.sampleRate / per;
  const c0 = ab.getChannelData(0), c1 = ab.numberOfChannels > 1 ? ab.getChannelData(1) : c0;
  let max = 0.001;
  for (let i = 0; i < n; i++) {
    let m = 0; const a = Math.floor(i * step), b = Math.min(c0.length, Math.floor((i + 1) * step));
    for (let j = a; j < b; j += 4) { const v = Math.abs(c0[j]) + Math.abs(c1[j]); if (v > m) m = v; }
    out[i] = m; if (m > max) max = m;
  }
  for (let i = 0; i < n; i++) out[i] = Math.min(1, out[i] / max);
  rec.peaks = out;
}

// ---------- imágenes a la resolución que haga falta ----------
// Las que se están usando se quedan listas; las demás se sueltan y se vuelven a preparar cuando hagan falta. Así un proyecto
// con muchas fotos no agota la memoria del móvil (cada una ocupa unos 8 MB)
const KEEP = 12; let held = false;
const freeImage = (k) => { const p = imgCache.get(k); imgCache.delete(k); if (p?._v) p._v.width = p._v.height = 0; }; // en iPhone, la memoria de un canvas no se libera hasta vaciarlo
function trimImages() { if (held) return; const big = [...imgCache.keys()].filter((k) => +k.split(':')[1] > 600); for (const k of big.slice(0, -KEEP)) if (imgCache.get(k)._v) freeImage(k); }
export function holdImages(on) { held = on; if (!on) trimImages(); } // al exportar manda el exportador
const fresh = (k, p) => { imgCache.delete(k); imgCache.set(k, p); }; // la usada más recientemente, al final
export function getImage(mid, maxSide = PREV) {
  const key = mid + ':' + maxSide, old = imgCache.get(key); if (old) { fresh(key, old); return old; }
  const p = (async () => { const rec = S.media.get(mid), img = await loadImgEl(rec.url); p._v = shrink(img, img.naturalWidth, img.naturalHeight, maxSide); letGo(img); trimImages(); return p._v; })();
  p.catch(() => imgCache.delete(key)); imgCache.set(key, p); return p;
}
let lastKey = '';
export function imageNow(mid, maxSide = 1600) { const key = mid + ':' + maxSide, p = imgCache.get(key), v = p && p._v; if (v && key !== lastKey) { lastKey = key; fresh(key, p); } return v; }
export const warmImage = (mid, maxSide = PREV) => getImage(mid, maxSide);
export const dropImage = (mid, side) => freeImage(mid + ':' + side);

// ---------- congelar fotograma ----------
export async function grabFrame(rec, t) {
  let canvas = null; await loadMB();
  if (rec.decodable && MB) {
    try {
      const input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
      const vt = await input.getPrimaryVideoTrack();
      const wc = await new MB.CanvasSink(vt).getCanvas(Math.max(t, await vt.getFirstTimestamp()));
      if (wc) { canvas = document.createElement('canvas'); canvas.width = wc.canvas.width; canvas.height = wc.canvas.height; canvas.getContext('2d').drawImage(wc.canvas, 0, 0); }
      input.dispose?.();
    } catch (e) { console.warn(e); }
  }
  if (!canvas) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = rec.url; document.getElementById('vhost').append(v);
    await withTimeout(new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('no se pudo leer el vídeo')); }), 10000, 'no se pudo leer el vídeo').catch((e) => { v.remove(); throw e; }); await seekEl(v, t);
    canvas = document.createElement('canvas'); canvas.width = v.videoWidth; canvas.height = v.videoHeight; canvas.getContext('2d').drawImage(v, 0, 0);
    v.remove();
  }
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.96));
  return importBlob(blob, { name: 'Fotograma', kind: 'image', src: 'freeze' });
}
