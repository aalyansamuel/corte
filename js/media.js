// Importación y análisis de medios: metadatos, miniaturas, audio descodificado y forma de onda.
// Lo pesado va en un hilo aparte (scan.js): el clip aparece en cuanto se saben sus medidas y el resto llega después.
import { S, uid, db, bus, idle, sleep } from './core.js';
import { decode, WEBKIT } from './sound.js';
import * as scan from './scan.js';

export let MB = null; // Mediabunny en la propia página: la usan el exportador y «Congelar»
export const loadMB = () => scan.loadMB().then((m) => (MB = m), (e) => { console.error('No se pudo cargar Mediabunny', e); return null; });

// ---------- hilo aparte ----------
let seq = 0, alone = typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function'; const crew = [], jobs = new Map(); // alone: sin hilo aparte, trabaja la página
const solo = (e) => Object.assign(e, { alone: true });
function hire(k) {
  if (crew[k]) return crew[k]; const w = (crew[k] = new Worker(new URL('./scan.worker.js', import.meta.url), { type: 'module' }));
  w.onmessage = ({ data: { id, out, part, error, alone: no } }) => { const j = jobs.get(id); if (!j) return; if (part) return j.part?.(part); jobs.delete(id); if (error) j.no(Object.assign(new Error(error), { alone: no })); else j.ok(out); };
  w.onerror = (e) => { e.preventDefault?.(); if (crew[k] === w) crew[k] = null; for (const [id, j] of [...jobs]) if (j.k === k) { jobs.delete(id); j.no(solo(new Error('sin hilo aparte'))); } };
  return w;
}
const many = (k) => [...jobs.values()].filter((j) => j.k === k).length;
const aside = (fn, args, part, move) => new Promise((ok, no) => { // los vídeos, en el primero; las fotos, en el que esté más libre de los dos
  const id = ++seq, k = fn === 'photo' && many(1) <= many(0) ? 1 : 0; jobs.set(id, { ok, no, part, k }); try { hire(k).postMessage({ id, fn, args }, move || []); } catch (e) { jobs.delete(id); no(solo(e)); }
});
export async function work(fn, args, part, move) {
  if (!alone) try { return await aside(fn, args, part, move); } catch (e) { if (!e.alone) throw e; console.warn('lectura en la propia página:', e.message); alone = true; }
  return scan[fn](...args, part);
}
export const warmScan = () => { work('warm', []).catch(() => {}); if (!WEBKIT && !alone) try { hire(1); } catch {} }; // mientras eliges los archivos, se va preparando

const imgCache = new Map(); // «id:lado» -> promesa con ._v al terminar
const KIND = (f) => {
  const t = (f.type || '').toLowerCase(), n = (f.name || '').toLowerCase();
  if (t.startsWith('video/') || /\.(mov|mp4|m4v|webm|mkv|3gp)$/.test(n)) return 'video';
  if (t.startsWith('image/') || /\.(jpe?g|png|heic|heif|webp|gif|avif)$/.test(n)) return 'image';
  if (t.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus|caf|aiff?)$/.test(n)) return 'audio';
  return null;
};

// ---------- miniaturas ----------
// Cada archivo tiene las suyas en una sola lámina. rec.thumbImgs: [{ t, img, x, y, w, h }], el trozo de lámina de cada instante
const cells = (s, img) => s.t.map((t, i) => ({ t, img, x: (i % s.cols) * s.w, y: Math.floor(i / s.cols) * s.h, w: s.w, h: s.h }));
const seen = (q) => q.img.complete !== false && (q.w ||= q.img.naturalWidth) && (q.h ||= q.img.naturalHeight); // las de proyectos antiguos van sueltas
export function drawThumb(ctx, q, x, y, w, h) { // llena el hueco sin deformarla
  if (!q || !seen(q)) return; const s = Math.max(w / q.w, h / q.h), sw = w / s, sh = h / s; ctx.drawImage(q.img, (q.x || 0) + (q.w - sw) / 2, (q.y || 0) + (q.h - sh) / 2, sw, sh, x, y, w, h);
}
export function thumbAlone(q) { // una miniatura como imagen suelta
  if (!q || !seen(q)) return null; if (q.cv) return q.cv; const c = document.createElement('canvas'); c.width = q.w; c.height = q.h; c.getContext('2d').drawImage(q.img, q.x || 0, q.y || 0, q.w, q.h, 0, 0, q.w, q.h); return (q.cv = c);
}
export const thumbNear = (rec, t) => rec?.thumbImgs?.length ? rec.thumbImgs.reduce((b, q) => (Math.abs(q.t - t) < Math.abs(b.t - t) ? q : b)) : null;
function keepSheet(rec, { im, opaque, ...sheet }) { if (opaque != null) rec.opaque = opaque && !rec.meta?.cutOf; rec.sheet = sheet; rec.thumbImgs = cells(sheet, im); bus.emit('thumb', rec.id); persist(rec); }

function runtime(rec) {
  rec.url ||= URL.createObjectURL(rec.blob); if (rec.thumbImgs) return rec;
  const pic = (src, then) => { const i = new Image(); i.decoding = 'async'; i.onload = then; i.src = src; return i; }, here = () => bus.emit('thumb', rec.id);
  if (rec.sheet) rec.thumbImgs = cells(rec.sheet, pic((rec._surl = URL.createObjectURL(new Blob([rec.sheet.jpg], { type: rec.opaque === false ? 'image/png' : 'image/jpeg' }))), here));
  else if (rec.thumbs?.length) { let n = rec.thumbs.length; const one = () => --n || here(); rec.thumbImgs = rec.thumbs.map((d) => ({ t: d.t, img: pic(d.url, one) })); }
  return rec;
}
const LATER = new Set(); // sin miniaturas (se cerró el proyecto antes de que estuvieran): se hacen ahora
const missing = (rec) => { if (rec.thumbImgs || rec.kind === 'audio' || rec.blind || rec.src === 'art' || LATER.has(rec.id)) return; LATER.add(rec.id); idle(() => { if (S.media.get(rec.id) !== rec) return LATER.delete(rec.id); (rec.kind === 'image' ? develop(rec, false) : reels(rec)).catch(() => {}).finally(() => LATER.delete(rec.id)); }); };

// ---------- almacén ----------
function admit(id, rec, blob) {
  if (S.media.has(id)) return S.media.get(id); if (!rec) return null;
  rec.blob ||= blob instanceof ArrayBuffer ? new Blob([blob], { type: rec.type }) : blob; if (!rec.blob) return null;
  runtime(rec); S.media.set(id, rec); missing(rec); return rec;
}
export async function loadMediaRecord(id) { if (S.media.has(id)) return S.media.get(id); const [rec, blob] = await db.many([['media', id], ['blob', id]]); return admit(id, rec, blob); }
export async function loadMedia(ids) { // los de un proyecto, de una vez. Devuelve los que faltan
  const want = ids.filter((id) => !S.media.has(id)); let got = null; try { got = await db.many(want.flatMap((id) => [['media', id], ['blob', id]])); } catch (e) { console.warn(e); }
  if (got) return want.filter((id, i) => !admit(id, got[i * 2], got[i * 2 + 1]));
  const lost = []; for (const id of want) if (!(await loadMediaRecord(id).catch(() => loadMediaRecord(id)).catch(() => null))) lost.push(id); return lost; // si uno está dañado, los demás se leen igual
}
// libera lo que ya no usa ningún proyecto abierto (audio decodificado, imágenes, URLs)
export function releaseMedia(keep = new Set()) {
  for (const [id, rec] of [...S.media]) {
    if (keep.has(id) || rec._saving) continue;
    for (const u of [rec.url, rec._surl]) if (u) URL.revokeObjectURL(u); rec.url = rec._surl = rec._ab = rec._abP = rec._img = rec.thumbImgs = null; S.media.delete(id);
  }
  for (const k of [...imgCache.keys()]) if (!S.media.has(k.split(':')[0])) freeImage(k);
}
let fullWarned = false; const RUN = new Set(['url', 'thumbImgs', 'unsaved', 'blob']); // solo sirven con la app abierta; también lo que empieza por «_»
// guarda en segundo plano y en orden: la edición no espera a que un vídeo de cientos de MB se copie al almacén
function persist(rec, withBlob = false) {
  const write = async () => {
    const blob = rec.blob, store = Object.fromEntries(Object.entries(rec).filter(([k]) => k[0] !== '_' && !RUN.has(k)));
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

// ---------- medidas y duración ----------
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
async function probeVideo(rec) {
  let known = false;
  try {
    const r = await withTimeout(work('info', [rec.blob]), 20e3, 'tarda demasiado');
    if (r.video) {
      rec.w = r.w; rec.h = r.h; rec.codec = r.codec; rec.dur = r.dur; rec.hdr = r.hdr; rec.fps = r.fps; rec.decodable = r.decodable; rec.hasAudio = r.audio;
      rec.bitrate = r.dur ? Math.round((rec.blob.size * 8) / r.dur) : 0; known = !!(r.w && r.dur);
    } else if (r.audio) { rec.kind = 'audio'; rec.hasAudio = true; } // un .mp4 o .mov que solo lleva sonido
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
async function probeImage(rec, soon) { const img = await loadImgEl(rec.url); rec.w = img.naturalWidth; rec.h = img.naturalHeight; rec.dur = 0; if (soon && WEBKIT) rec._img = img; else letGo(img); } // sin descodificarla: es un momento. soon: se va a ver ya, no hace falta volver a cargarla
const letGo = (img) => { img.onload = img.onerror = null; img.removeAttribute('src'); }; // la foto a tamaño completo (50 MB o más ya descodificada) no se queda en memoria
function loadImgEl(url) {
  return new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('imagen no compatible')); i.src = url; });
}
function shrink(img, w, h, maxSide) {
  const r = Math.min(1, maxSide / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * r)); c.height = Math.max(1, Math.round(h * r));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c;
}

// ---------- importación ----------
let askedPersist = false;
// devuelve el registro en cuanto se saben sus medidas; las miniaturas y el sonido de los vídeos llegan después
export async function importBlob(blob, { name, kind, src = 'file', meta = null, id = null, soon = false } = {}) {
  kind ||= KIND({ type: blob.type, name: name || '' });
  if (!kind) throw new Error('tipo de archivo no compatible');
  if (id) { const had = S.media.get(id) || (await loadMediaRecord(id).catch(() => null)); if (had) return had; }
  const rec = { id: id || uid(), at: Date.now(), kind, name: name || (kind === 'audio' ? 'Audio' : kind === 'image' ? 'Foto' : 'Vídeo'), type: blob.type, size: blob.size, blob, src, meta };
  runtime(rec);
  try {
    if (kind === 'video') { await probeVideo(rec); kind = rec.kind; }
    else if (kind === 'image') await probeImage(rec, soon).catch((e) => { throw /\.hei[cf]$/i.test(name || '') || /hei[cf]/.test(blob.type) ? new Error('este navegador no abre fotos HEIC. Ábrela desde el iPhone o pásala a JPG') : e; });
    if (kind === 'audio') { const ab = await getAudioBuffer(rec); if (!ab) throw new Error('no se pudo leer el audio'); rec.dur = ab.duration; }
  } catch (e) { URL.revokeObjectURL(rec.url); throw e; }
  S.media.set(rec.id, rec);
  if (kind === 'audio') await computePeaks(rec);
  persist(rec, true);
  if (kind === 'video') backgroundWork(rec); else if (kind === 'image' && src !== 'file' && src !== 'art') develop(rec, true).catch((e) => S.media.get(rec.id) === rec && console.warn(e));
  if (!askedPersist) { askedPersist = true; idle(() => { try { navigator.storage?.persist?.(); } catch {} }); }
  return rec;
}
// varias a la vez, manteniendo el orden
export async function importFiles(files) {
  const list = [...files], out = new Array(list.length); let next = 0;
  const run = async () => {
    while (next < list.length) {
      const i = next++, f = list[i];
      try { out[i] = await importBlob(f, { name: f.name, soon: i < 2 }); if (i < 2 && out[i].kind === 'image') develop(out[i], true).catch(() => {}); }
      catch (e) { console.error(e); bus.emit('toast', `No se pudo importar ${f.name || 'el archivo'}: ${e.message}`); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(5, list.length) }, run));
  if (out.some((r) => r?.blind)) bus.emit('toast', 'Este navegador no puede mostrar vídeos HEVC (el formato del iPhone). Puedes ponerle una canción y exportarlo con «Copia directa», o editarlo desde el iPhone.');
  const recs = out.filter(Boolean); recs.filter((r) => r.kind === 'image').forEach((r, i) => develop(r, i < KEEP - 2).catch((e) => S.media.get(r.id) === r && console.warn(e))); // las primeras quedan listas para verse
  return recs;
}
function backgroundWork(rec) {
  const v = !rec.blind && reels(rec), a = rec.hasAudio && getAudioBuffer(rec).then(() => bus.emit('media', rec.id)); // primero, lo que se ve
  Promise.all([a, v]).then(() => persist(rec));
}

// ---------- miniaturas de los vídeos ----------
let reel = Promise.resolve(); // de uno en uno, para no acaparar el descodificador
const reels = (rec) => (reel = reel.then(async () => {
  if (S.media.get(rec.id) !== rec) return; const show = (s) => { rec.thumbImgs = cells(s, s.im); bus.emit('thumb', rec.id); };
  if (rec.decodable) try { return keepSheet(rec, await withTimeout(work('strip', [rec.blob, rec.dur], show), 60e3, 'tarda demasiado')); } catch (e) { console.warn('miniaturas con WebCodecs fallaron', e); }
  if (!rec.url) return; const n = Math.max(4, Math.min(16, Math.ceil(rec.dur / 1.2))), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = rec.url; document.getElementById('vhost').append(v);
  try {
    await withTimeout(new Promise((r, j) => { if (v.readyState >= 1) return r(); v.onloadedmetadata = r; v.onerror = () => j(new Error('sin miniaturas')); }), 10000, 'sin miniaturas');
    const H = 120, w = Math.round((H * v.videoWidth) / v.videoHeight) || H, c = document.createElement('canvas'), s = { w, h: H, cols: 8, t: [], im: c }; c.width = w * Math.min(8, n); c.height = H * Math.ceil(n / 8); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    for (let i = 0; i < n; i++) { const t = (rec.dur * (i + 0.5)) / n; await seekEl(v, t); x.drawImage(v, (i % 8) * w, Math.floor(i / 8) * H, w, H); s.t.push(t); if (i % 4 === 0) show(s); }
    keepSheet(rec, { ...s, jpg: await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.72)).then((b) => b.arrayBuffer()) });
  } catch (e) { console.warn(e); } finally { v.removeAttribute('src'); v.load(); v.remove(); }
}).catch((e) => console.warn(e)));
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
// Una canción entera descodificada ocupa unos 90 MB: las que se han probado y no se usan, se sueltan
export function restSounds() { const p = S.project, used = new Set(p ? [...p.aud, ...p.main, ...p.ovl].map((x) => x.mid) : []); for (const r of S.media.values()) if (r.kind === 'audio' && r._ab && !used.has(r.id)) r._ab = r._abP = null; }
async function decodeAudio(rec) {
  if (rec.kind === 'video' || /^video\//.test(rec.blob.type)) {
    try {
      const r = await withTimeout(work('sound', [rec.blob]), 20e3 + (rec.dur || 0) * 400, 'tarda demasiado'); if (r?.none) { rec.hasAudio = false; return null; }
      if (r) { const ab = new AudioBuffer({ length: r.planes[0].length, numberOfChannels: r.planes.length, sampleRate: r.rate }); r.planes.forEach((d, c) => { ab.copyToChannel(d, c); r.planes[c] = null; }); rec.peaks = r.peaks; return ab; }
    } catch (e) { console.warn('audio con WebCodecs falló', e); }
    if (rec.blob.size > 450e6) return null;
  }
  try {
    return await decode(await rec.blob.arrayBuffer());
  } catch (e) { console.warn('decodeAudioData falló', e); if (rec.kind === 'video') rec.hasAudio = false; return null; }
}
export async function computePeaks(rec) { // por partes: una canción entera no traba la pantalla
  const ab = rec._ab; if (!ab || rec.peaks) return; const L = ab.getChannelData(0), R = ab.getChannelData(ab.numberOfChannels > 1 ? 1 : 0), out = scan.shape(L.length, ab.sampleRate);
  for (let i = 0; i < out.length; i += 2000) { scan.loud(L, R, ab.sampleRate, out, i, Math.min(out.length, i + 2000)); if (i + 2000 < out.length) await sleep(0); } rec.peaks = scan.level(out);
}

// ---------- imágenes a la resolución que haga falta ----------
// Las que se están usando se quedan listas; las demás se sueltan y se vuelven a preparar cuando hagan falta. Así un proyecto
// con muchas fotos no agota la memoria del móvil (cada una ocupa unos 8 MB)
const PREV = 1600, MINI = 240, KEEP = 12; let held = false; // PREV: lado mayor de las fotos en la vista previa
const freeImage = (k) => { const p = imgCache.get(k), v = p?._v; imgCache.delete(k); if (v?.close) v.close(); else if (v) v.width = v.height = 0; }; // en iPhone, la memoria de un canvas no se libera hasta vaciarlo
function trimImages() { if (held) return; const big = [...imgCache.keys()].filter((k) => +k.split(':')[1] > 600); for (const k of big.slice(0, -KEEP)) if (imgCache.get(k)._v) freeImage(k); }
export function holdImages(on) { held = on; if (!on) trimImages(); } // al exportar manda el exportador
const fresh = (k, p) => { imgCache.delete(k); imgCache.set(k, p); }; // la usada más recientemente, al final
// Descodificar una foto grande cuesta: van de dos en dos (las enormes, de una en una) y primero las que se están viendo.
// `how`: 'look', la que se ve ahora (si al moverse deprisa se acumulan, las que ya han pasado pierden el turno); 'calm', sin prisa
const line = []; let load = 0;
const next = () => { while (line.length && (!load || load + line[0].cost <= 2)) { const j = line.shift(); load += j.cost; j.go().finally(() => { load -= j.cost; next(); }); } };
const enqueue = (key, rec, how, fn) => new Promise((ok, no) => {
  if (how === 'look') { const old = line.filter((j) => j.how === how); if (old.length > 2) { const j = old.pop(); line.splice(line.indexOf(j), 1); j.no(new Error('ya no se ve')); } }
  line[how === 'calm' ? 'push' : 'unshift']({ key, how, no, cost: rec.w * rec.h > 3e7 ? 2 : 1, go: () => fn().then(ok, no) }); next();
});
async function unpack(rec, side, thumb, give = () => {}) { // da la foto a la medida pedida en cuanto la tiene y, después, su miniatura si hace falta
  if (!WEBKIT && !alone) try { return keepSheetOf(rec, await aside('photo', [rec.blob, side, thumb ? MINI : 0], (p) => give(p.im))); } catch (e) { if (e.alone) alone = true; } // en Safari no: ahí las fotos HDR saldrían con otra luz
  if (!rec.url) throw new Error('ya no está'); const img = rec._img || (await loadImgEl(rec.url)); // se ha cerrado el proyecto mientras esperaba su turno
  rec._img = null; await Promise.race([img.decode?.().catch(() => {}), sleep(3000)]); await turn(); // el navegador la descodifica sin trabar la página
  const w = img.naturalWidth, h = img.naturalHeight, im = side ? shrink(img, w, h, side) : null, small = thumb ? shrink(im || img, im ? im.width : w, im ? im.height : h, MINI) : null; letGo(img); if (im) give(im); if (!small || S.media.get(rec.id) !== rec) return;
  rec.thumbImgs = cells({ w: small.width, h: small.height, cols: 1, t: [0] }, small); bus.emit('thumb', rec.id); idle(async () => { await turn(); keepSheetOf(rec, { sheet: await scan.mini(small, rec.type) }); }); // pasarla ya a JPG obligaría a esperar a la gráfica
}
let drawn = Promise.resolve(); // como mucho una foto grande por imagen de pantalla: entre una y otra da tiempo a pintar
const turn = () => (drawn = drawn.then(() => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 120); })));
const keepSheetOf = (rec, { sheet }) => { if (sheet && S.media.get(rec.id) === rec) keepSheet(rec, sheet); };
const develop = (rec, whole) => (whole ? getImage(rec.id, PREV, 'calm') : rec.thumbImgs ? Promise.resolve() : enqueue(rec.id, rec, 'calm', async () => { if (S.media.get(rec.id) === rec && !rec.thumbImgs) await unpack(rec, 0, true); }));
export function getImage(mid, maxSide = PREV, how = '') {
  const key = mid + ':' + maxSide, old = imgCache.get(key); if (old) { fresh(key, old); if (how !== 'calm' && !old._v) { const i = line.findIndex((j) => j.key === key); if (i >= 0 && !how) line[i].how = ''; if (i > 0) line.unshift(...line.splice(i, 1)); } return old; }
  const rec = S.media.get(mid); if (!rec) return Promise.reject(new Error('sin imagen'));
  const p = new Promise((ok, no) => enqueue(key, rec, how, () => unpack(rec, maxSide, maxSide === PREV && !rec.thumbImgs, (im) => { if (imgCache.get(key) === p) p._v = im; trimImages(); ok(im); })).then(() => no(new Error('sin imagen')), no)); // el «no» no hace nada si ya se ha dado la imagen
  imgCache.set(key, p); p.catch(() => imgCache.get(key) === p && imgCache.delete(key)); return p;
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
