// Importación y análisis de medios: metadatos, miniaturas, audio decodificado y forma de onda.
import { S, uid, db, bus, ac } from './core.js';

// Mediabunny (lectura y escritura de MP4 con WebCodecs). Se carga aparte para que la app arranque aunque falle.
const MB_URL = '../vendor/mediabunny.min.mjs';
export let MB = null;
export const mbReady = import(MB_URL).then((m) => (MB = m)).catch((e) => { console.error('No se pudo cargar Mediabunny', e); return null; });
const KIND = (f) => {
  const t = (f.type || '').toLowerCase(), n = (f.name || '').toLowerCase();
  if (t.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv|3gp)$/.test(n)) return 'video';
  if (t.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif|avif)$/.test(n)) return 'image';
  if (t.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus|caf|aiff?)$/.test(n)) return 'audio';
  return null;
};

function runtime(rec) {
  rec.url ||= URL.createObjectURL(rec.blob);
  rec.thumbImgs ||= (rec.thumbs || []).map((d) => { const i = new Image(); i.src = d.url; return { t: d.t, img: i }; });
  return rec;
}
export async function loadMediaRecord(id) {
  if (S.media.has(id)) return S.media.get(id);
  const rec = await db.get('media', id); if (!rec) return null;
  rec.blob ||= await db.get('blob', id); if (!rec.blob) return null;
  runtime(rec); S.media.set(id, rec); return rec;
}
async function persist(rec, withBlob = false) {
  const { url, thumbImgs, _ab, _img, _abP, blob, ...store } = rec;
  try { if (withBlob) await db.put('blob', blob, rec.id); await db.put('media', store); } catch (e) { console.warn('media no guardado', e); }
}

// ---------- sondeo ----------
async function probeVideo(rec) {
  try {
    const input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack();
    if (vt) {
      rec.w = vt.displayWidth; rec.h = vt.displayHeight; rec.codec = vt.codec || '';
      rec.dur = await input.computeDuration();
      try { rec.hdr = await vt.hasHighDynamicRange(); } catch {}
      try { const fr = await vt.computeFrameRateMetrics(); rec.fps = Math.round(fr.bestGuessFrameRate * 100) / 100; } catch {}
      try { rec.decodable = await vt.canDecode(); } catch { rec.decodable = false; }
      const at = await input.getPrimaryAudioTrack(); rec.hasAudio = !!at;
      rec.bitrate = rec.dur ? Math.round((rec.blob.size * 8) / rec.dur) : 0;
      input.dispose?.();
      if (rec.w && rec.dur) return;
    }
  } catch (e) { console.warn('mediabunny no pudo leer', e); }
  // alternativa: reproductor del navegador
  await new Promise((res, rej) => {
    const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; v.src = rec.url;
    v.onloadedmetadata = () => { rec.w = v.videoWidth; rec.h = v.videoHeight; rec.dur = v.duration; rec.hasAudio = true; rec.decodable = false; res(); };
    v.onerror = () => rej(new Error('Formato de vídeo no compatible'));
  });
}
async function probeImage(rec) {
  const img = await loadImgEl(rec.url);
  rec.w = img.naturalWidth; rec.h = img.naturalHeight; rec.dur = 0;
}
function loadImgEl(url) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('Imagen no compatible')); i.src = url; });
}

// ---------- importación ----------
export async function importBlob(blob, { name, kind, src = 'file', meta = null } = {}) {
  await mbReady;
  kind ||= KIND({ type: blob.type, name: name || '' });
  if (!kind) throw new Error('Tipo de archivo no compatible');
  const rec = { id: uid(), kind, name: name || (kind === 'audio' ? 'Audio' : kind === 'image' ? 'Foto' : 'Vídeo'), type: blob.type, size: blob.size, blob, src, meta, thumbs: [] };
  runtime(rec);
  if (kind === 'video') await probeVideo(rec);
  else if (kind === 'image') await probeImage(rec);
  else { const ab = await getAudioBuffer(rec); if (!ab) throw new Error('No se pudo leer el audio'); rec.dur = ab.duration; }
  S.media.set(rec.id, rec);
  if (kind === 'image') await imageThumb(rec);
  await persist(rec, true);
  if (kind === 'video') backgroundWork(rec);
  if (kind === 'audio') { computePeaks(rec); persist(rec); }
  try { navigator.storage?.persist?.(); } catch {}
  return rec;
}
export async function importFiles(files) {
  const out = [];
  for (const f of files) {
    try { out.push(await importBlob(f, { name: f.name })); }
    catch (e) { console.error(e); bus.emit('toast', `No se pudo importar ${f.name || 'el archivo'}: ${e.message}`); }
  }
  return out;
}
async function backgroundWork(rec) {
  try { await videoThumbs(rec); } catch (e) { console.warn(e); }
  bus.emit('media', rec.id);
  if (rec.hasAudio) { await getAudioBuffer(rec); computePeaks(rec); bus.emit('media', rec.id); }
  persist(rec);
}

// ---------- miniaturas ----------
const TH = 96;
function toThumb(src, w, h) {
  const r = Math.min(1, TH * 1.6 / Math.max(w, h)); const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(w * r)); c.height = Math.max(2, Math.round(h * r));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
async function imageThumb(rec) {
  const img = await loadImgEl(rec.url);
  rec.thumbs = [{ t: 0, url: toThumb(img, img.naturalWidth, img.naturalHeight) }];
  rec.thumbImgs = null; runtime(rec);
}
async function videoThumbs(rec) {
  const n = Math.max(4, Math.min(40, Math.ceil(rec.dur / 1.2)));
  const times = Array.from({ length: n }, (_, i) => (rec.dur * (i + 0.5)) / n);
  const out = [];
  if (rec.decodable) {
    try {
      const input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
      const vt = await input.getPrimaryVideoTrack();
      const sink = new MB.CanvasSink(vt, { height: TH, poolSize: 1 });
      let i = 0;
      for await (const wc of sink.canvasesAtTimestamps(times)) {
        if (wc) out.push({ t: times[i], url: toThumb(wc.canvas, wc.canvas.width, wc.canvas.height) });
        i++;
        if (i % 6 === 0) { rec.thumbs = out.slice(); rec.thumbImgs = null; runtime(rec); bus.emit('media', rec.id); }
      }
      input.dispose?.();
    } catch (e) { console.warn('miniaturas con WebCodecs fallaron', e); out.length = 0; }
  }
  if (!out.length) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = rec.url;
    document.getElementById('vhost').append(v);
    await new Promise((r) => (v.readyState >= 1 ? r() : (v.onloadedmetadata = r)));
    for (const t of times.slice(0, 16)) {
      await seekEl(v, t);
      out.push({ t, url: toThumb(v, v.videoWidth, v.videoHeight) });
    }
    v.remove(); v.src = '';
  }
  rec.thumbs = out; rec.thumbImgs = null; runtime(rec);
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
        const parts = []; let sr = 0, ch = 1, end = 0;
        for await (const wb of new MB.AudioBufferSink(at).buffers()) {
          parts.push(wb); sr ||= wb.buffer.sampleRate; ch = Math.max(ch, wb.buffer.numberOfChannels); end = Math.max(end, wb.timestamp + wb.buffer.duration);
        }
        input.dispose?.();
        if (parts.length) {
          const chs = Math.min(2, ch), len = Math.ceil(end * sr);
          const out = new AudioBuffer({ length: Math.max(1, len), numberOfChannels: chs, sampleRate: sr });
          for (const { buffer, timestamp } of parts) {
            const off = Math.max(0, Math.round(timestamp * sr));
            for (let c = 0; c < chs; c++) {
              const data = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
              const room = len - off; if (room <= 0) continue;
              out.copyToChannel(room < data.length ? data.subarray(0, room) : data, c, off);
            }
          }
          return out;
        }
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

// ---------- imágenes a resolución de vista previa o completa ----------
const imgCache = new Map();
export function getImage(mid, maxSide = 1600) {
  const key = mid + ':' + maxSide;
  if (!imgCache.has(key)) imgCache.set(key, (async () => {
    const rec = S.media.get(mid); const img = await loadImgEl(rec.url);
    const w = img.naturalWidth, hh = img.naturalHeight, r = Math.min(1, maxSide / Math.max(w, hh));
    if (r >= 0.999) return img;
    const c = document.createElement('canvas'); c.width = Math.round(w * r); c.height = Math.round(hh * r);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  })());
  return imgCache.get(key);
}
export function imageNow(mid, maxSide = 1600) { const p = imgCache.get(mid + ':' + maxSide); return p && p._v; }
export async function warmImage(mid, maxSide = 1600) { const p = getImage(mid, maxSide); p._v = await p; return p._v; }
export function dropImageCache() { imgCache.clear(); }

// ---------- congelar fotograma ----------
export async function grabFrame(rec, t) {
  let canvas = null; await mbReady;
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
    await new Promise((r) => (v.onloadeddata = r)); await seekEl(v, t);
    canvas = document.createElement('canvas'); canvas.width = v.videoWidth; canvas.height = v.videoHeight; canvas.getContext('2d').drawImage(v, 0, 0);
    v.remove();
  }
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.96));
  return importBlob(blob, { name: 'Fotograma', kind: 'image', src: 'freeze' });
}
