// Exportación en máxima calidad: renderizado fotograma a fotograma + WebCodecs (H.264/HEVC + AAC) en MP4.
import { S, h, icon, $, toast, fmt, fmtBytes, canvasSize, projDur, clamp, touch, changed, sleep, IN_CLAUDE } from './core.js';
import { openSheet, closeSheet, seg, slider, note, label, toggle, btn, btns } from './kit.js';
import { MB, loadMB, getAudioBuffer, warmImage, imageNow, dropImage, holdImages, seekEl } from './media.js';
import { drawFrame, visualsAt, frameState, loadFonts, effAdj, shownSize } from './render.js';
import { isNeutral } from './gl.js';
import { ac, audioItems, mayClip, schedule, makeMaster, render, RATE } from './sound.js';
import { previewSource, syncVideos, viewT, pause } from './player.js';
import { samples, swapSamples, steps, toEdits, MAX } from './whole.js';

const RES = [[720, '720p'], [1080, '1080p'], [1440, '2K'], [2160, '4K']];
export function videoBitrate(w, hh, fps, q, codec, mbps) {
  if (q === 'custom' && mbps) return mbps * 1e6;
  const k = q === 'high' ? 0.45 : 0.9, b = w * hh * Math.pow(fps, 0.8) * k * (codec === 'hevc' ? 0.65 : 1);
  return Math.round(clamp(b, 3e6, codec === 'hevc' ? 90e6 : 100e6));
}
// Copia directa: si a la imagen no se le ha hecho nada (solo música, volumen o recorte), los fotogramas originales
// se copian tal cual al archivo nuevo. Es casi instantáneo y no pierde nada de calidad.
export function directClip() {
  const p = S.project, c = p.main[0], rec = c && S.media.get(c.mid);
  if (p.main.length !== 1 || p.ovl.length || !rec || c.kind !== 'video' || !/^(avc|hevc)$/.test(rec.codec || '')) return null;
  if (c.speed !== 1 || c.x || c.y || c.scale !== 1 || c.rot || c.flip || (c.op ?? 1) !== 1 || c.anIn !== 'none' || c.anOut !== 'none' || !isNeutral(effAdj(c))) return null;
  const [w, hh] = canvasSize(p.ratio, 1080); if (Math.abs((rec.w / rec.h) / (w / hh) - 1) > 0.006) return null;
  return { c, rec };
}
async function directStart(d) { // el corte inicial tiene que caer en un fotograma clave
  await loadMB(); if (!MB) return null;
  const input = new MB.Input({ source: new MB.BlobSource(d.rec.blob), formats: MB.ALL_FORMATS }), vt = await input.getPrimaryVideoTrack(), sink = new MB.EncodedPacketSink(vt);
  const first = await sink.getFirstPacket(), k = d.c.in <= 0.02 ? first : await sink.getKeyPacket(d.c.in + 0.02);
  const ok = k && k.type === 'key' && (d.c.in <= 0.02 || Math.abs(k.timestamp - d.c.in) <= 0.021);
  if (!ok) { input.dispose?.(); return null; } return { input, vt, sink, k };
}
const caps = { hevc: null };
export function openExport() {
  pause();
  const p = S.project, e = p.exp; const T = projDur();
  if (T <= 0) return toast('Añade algún vídeo o foto primero');
  if (!p.main.length && !p.ovl.length) return toast('Solo hay audio: añade una foto o un vídeo para poder exportar');
  const d = directClip(); let direct = false;
  openSheet('Exportar', (b, foot) => {
    const info = h('div', { class: 'note', style: { textAlign: 'center', margin: '0 0 10px' } });
    const upd = () => {
      if (direct) { info.textContent = `${d.rec.w} × ${d.rec.h} · ${Math.round(d.rec.fps || 30)} fps · ${fmt(T)}`; return; }
      const [w, hh] = canvasSize(p.ratio, e.res), vb = videoBitrate(w, hh, e.fps, e.q, e.codec, e.mbps);
      info.textContent = `${w} × ${hh} · ${(vb / 1e6).toFixed(0)} Mbps · ≈ ${fmtBytes(((vb + 320e3) * T) / 8)}`;
    };
    const set = (k) => (v) => { e[k] = isNaN(+v) ? v : +v; changed(); upd(); custom.style.display = e.q === 'custom' ? '' : 'none'; };
    const custom = slider('Mbps', () => e.mbps || 30, (v) => { e.mbps = v; upd(); }, { min: 4, max: 150, step: 1, show: (v) => String(v), undo: false });
    custom.style.display = e.q === 'custom' ? '' : 'none';
    // aparece solo si se puede; se activa sola cuando recomprimir no aportaría nada
    const rest = h('div'), setD = (v) => { direct = v; tg.refresh(); rest.style.display = v ? 'none' : ''; upd(); }, tg = toggle('Copia directa', () => direct, (v) => setD(v), { undo: false });
    const dBox = h('div', { style: { display: 'none' } }, btns(tg), note('No has cambiado la imagen: se copia tal cual, sin perder nada de calidad y en segundos.'));
    const codecSeg = seg([['avc', 'H.264, compatible'], ['hevc', 'HEVC, pesa menos']], e.codec, set('codec')), more = h('div'), open = btn('Más opciones', () => { more.style.display = ''; open.remove(); }, 'sm', icon('dn'));
    // la canción entera se pone después, en Edits; si lo que hay es una muestra, se ofrece cambiarla
    const songBox = h('div'), tip = note(''), row = (t, s, x) => h('div', { class: 'xsong' }, icon('music'), h('div', { class: 'tx' }, h('b', {}, t), h('span', {}, s)), x);
    const songs = () => { const g = p.song, m = !g && samples()[0]; tip.textContent = g ? 'Mejor 4K: Edits vuelve a exportar el vídeo y así no pierde detalle.' : '1080p para Instagram y TikTok; 4K para tu galería.';
      songBox.replaceChildren(g ? row(g.title, T > MAX ? `Se pone en Edits. Si lo descargas de allí, la canción solo entra en vídeos de hasta ${MAX} s.` : 'Se pone en Edits: el vídeo sale de aquí sin ella.', h('button', { class: 'ibtn mut', 'aria-label': 'Quitar ' + g.title, onclick: () => { touch(); delete p.song; changed(); songs(); } }, icon('close')))
        : m ? row(m.meta?.title || m.name, 'Es una muestra de 30 s, pensada para escuchar.', btn('Usar entera', () => { swapSamples(); songs(); })) : ''); };
    songs(); b.append(songBox, dBox, rest);
    rest.append(label('Resolución'), seg(RES, e.res, set('res')), tip,
      label('Fotogramas por segundo'), seg([24, 25, 30, 50, 60].map((v) => [v, String(v)]), e.fps, set('fps')), open, more);
    more.append(label('Calidad'), seg([['high', 'Alta'], ['max', 'Máxima'], ['custom', 'A medida']], e.q, set('q')), custom, label('Formato del archivo'), codecSeg,
      btns(toggle('Modo compatible', () => e.mode === 'compat', (v) => { e.mode = v ? 'compat' : 'auto'; changed(); }, { undo: false })), note('Úsalo solo si un vídeo sale con colores raros o la exportación falla: es más lento.'));
    if (e.q === 'max' && e.codec === 'avc' && e.mode !== 'compat') more.style.display = 'none'; else open.remove(); // lo que ya está al máximo no estorba
    foot.append(info, btn('Exportar vídeo', () => { closeSheet(); runExport({ ...e, direct }); }, 'main wide'));
    upd();
    const calm = MB ? Promise.resolve() : sleep(380); // la primera vez, el exportador se carga cuando el panel ya ha terminado de subir
    if (d) calm.then(() => directStart(d)).then((r) => { if (!r) return; r.input.dispose?.(); dBox.style.display = ''; if (d.rec.blind || (Math.min(d.rec.w, d.rec.h) <= e.res && (d.rec.codec === 'avc' || e.codec === 'hevc'))) setD(true); }).catch(() => {});
    const hv = codecSeg.children[1], off = () => { hv.disabled = true; hv.style.opacity = 0.35; if (e.codec === 'hevc') { e.codec = 'avc'; codecSeg.paint('avc'); upd(); } };
    if (caps.hevc === false) off(); // HEVC solo se ofrece si el dispositivo sabe crearlo
    else if (caps.hevc === null) calm.then(loadMB).then((m) => m && m.canEncodeVideo('hevc', { width: 1920, height: 1080 })).then((ok) => { caps.hevc = !!ok; if (!ok) off(); }).catch(off);
  }, { over: true });
}

// ---------- fuente de fotogramas para exportar ----------
class ExportSource {
  constructor(W, H, fps, N, mode) { this.W = W; this.H = H; this.fps = fps; this.N = N; this.mode = mode; this.maxSide = 4096; this.exact = true; this.cur = new Map(); this.sinks = new Map(); this.sizes = new Map(); this.shots = new Map(); holdImages(true); }
  img(mid) { return imageNow(mid, 600); }
  back(mid) { return imageNow(mid, this.sizes.get('back')); }
  // Cada foto se prepara una vez, justo al tamaño en que se va a ver, poco antes de que salga, y se suelta después:
  // un vídeo con decenas de fotos en 4K no las tiene todas en memoria a la vez
  async photos() {
    const clips = [...S.project.main, ...S.project.ovl].filter((c) => c.kind === 'image');
    for (const c of clips) { const r = S.media.get(c.mid); this.sizes.set(c.id, Math.min(4096, Math.max(64, Math.ceil(shownSize(c, r.w, r.h, this.W, this.H))))); }
    const bg = S.project.bg, r = bg.mode === 'image' && bg.mid && S.media.get(bg.mid); if (r) { const side = Math.min(4096, Math.ceil(Math.max(this.W / r.w, this.H / r.h) * Math.max(r.w, r.h))); this.sizes.set('back', side); await warmImage(bg.mid, side); }
    await Promise.all(clips.filter((c) => c.orig).map((c) => warmImage(c.orig, 600)));
  }
  shot(c) { let p = this.shots.get(c.id); if (!p) { p = warmImage(c.mid, this.sizes.get(c.id)); p.catch(() => {}); this.shots.set(c.id, p); } return p; }
  frame(c) {
    if (c.kind !== 'image') return this.cur.get(c.id) || null;
    const im = imageNow(c.mid, this.sizes.get(c.id)), r = S.media.get(c.mid); return im ? { el: im, w: r.w, h: r.h, still: c.mid, orig: c.orig, opaque: r.opaque ?? /jpe?g|heic|heif/i.test(r.type), now: true } : null;
  }
  plan() { // lista de instantes de origen por clip, en orden, y clips activos por fotograma
    const lists = new Map(), pics = new Map(); this.frameIds = []; this.starts = new Map(); this.ends = new Map(); const at = (m, i, x) => m.set(i, [...(m.get(i) || []), x]);
    for (let i = 0; i < this.N; i++) {
      const ids = [];
      for (const v of visualsAt((i + 0.5) / this.fps)) if (v.c.kind === 'image') { const q = pics.get(v.c.id); if (q) q.last = i; else pics.set(v.c.id, { c: v.c, first: i, last: i }); }
      else { // a mitad del fotograma: nunca cae justo en la frontera entre dos imágenes
        let l = lists.get(v.c.id); if (!l) { lists.set(v.c.id, (l = { c: v.c, ts: [], last: i })); at(this.starts, Math.max(0, i - 20), v.c.id); }
        l.ts.push(v.srcT); l.last = i; ids.push(v.c.id);
      }
      this.frameIds.push(ids);
    }
    this.lists = lists; this.picAhead = new Map(); this.picNow = new Map(); const until = new Map();
    for (const q of pics.values()) { at(this.picAhead, Math.max(0, q.first - 20), q.c); at(this.picNow, q.first, q.c); const k = q.c.mid + ':' + this.sizes.get(q.c.id); until.set(k, Math.max(until.get(k) || 0, q.last)); }
    for (const [k, i] of until) at(this.ends, i, k);
  }
  open(id) { let s = this.sinks.get(id); if (!s) this.sinks.set(id, (s = this.start(id))); return s; }
  async start(id) {
    const L = this.lists.get(id), c = L.c, rec = S.media.get(c.mid), s = { L, pos: 0 };
    if (this.mode !== 'compat' && rec.decodable !== false) {
      try {
        s.input = new MB.Input({ source: new MB.BlobSource(rec.blob), formats: MB.ALL_FORMATS });
        const vt = await s.input.getPrimaryVideoTrack(), first = await vt.getFirstTimestamp(), end = rec.dur - 0.001, ts = L.ts.map((x) => clamp(x, first, end));
        if (isNeutral(effAdj(c))) { s.kind = 'sample'; s.it = new MB.VideoSampleSink(vt).samplesAtTimestamps(ts)[Symbol.asyncIterator](); } // sin filtros: del descodificador al lienzo, sin copias intermedias
        else {
          const need = Math.min(1, (shownSize(c, vt.displayWidth, vt.displayHeight, this.W, this.H) * 1.2) / Math.max(vt.displayWidth, vt.displayHeight));
          s.kind = 'canvas'; s.it = new MB.CanvasSink(vt, { width: Math.max(16, Math.round((vt.displayWidth * need) / 2) * 2), poolSize: 3 }).canvasesAtTimestamps(ts)[Symbol.asyncIterator]();
        }
        s.next = s.it.next(); s.next.catch(() => {}); return s; // empieza a descodificar ya
      } catch (e) { console.warn('decodificador WebCodecs no disponible, uso el reproductor', e); }
    }
    await this.toElement(s, rec); return s;
  }
  async toElement(s, rec) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = rec.url;
    document.getElementById('vhost').append(v); await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('No se pudo abrir un vídeo')); });
    s.kind = 'el'; s.v = v;
  }
  async prepare(i) {
    for (const id of this.starts.get(i) || []) this.open(id).catch(() => {}); // el clip siguiente se abre 20 fotogramas antes
    for (const k of this.ends.get(i - 1) || []) { const [mid, side] = k.split(':'); if (+side !== 1600 && +side !== 600) dropImage(mid, side); } // esas dos medidas las usa la vista previa
    for (const c of this.picAhead.get(i) || []) this.shot(c);
    for (const c of this.picNow.get(i) || []) await this.shot(c);
    for (const id of this.frameIds[i]) {
      const L = this.lists.get(id), s = await this.open(id), want = L.ts[s.pos++];
      if (s.kind !== 'el') {
        try {
          const r = await s.next; s.next = s.it.next(); s.next.catch(() => {}); const v = r.value;
          if (v && s.kind === 'sample') { this.cur.get(id)?.sample?.close(); this.cur.set(id, { sample: v, w: v.displayWidth, h: v.displayHeight, opaque: true }); }
          else if (v) this.cur.set(id, { el: v.canvas, w: v.canvas.width, h: v.canvas.height, opaque: true });
          continue;
        } catch (e) { console.warn('fallo al decodificar, cambio a modo compatible', e); try { s.input.dispose?.(); } catch {} await this.toElement(s, S.media.get(L.c.mid)); }
      }
      await seekEl(s.v, want); this.cur.get(id)?.sample?.close(); this.cur.set(id, { el: s.v, w: s.v.videoWidth, h: s.v.videoHeight, opaque: true });
    }
    for (const id of this.sinks.keys()) if (i > this.lists.get(id).last) this.drop(id);
  }
  drop(id) { const p = this.sinks.get(id); this.sinks.delete(id); this.cur.get(id)?.sample?.close(); this.cur.delete(id); p.then((s) => this.close(s)).catch(() => {}); }
  close(s) {
    s.next?.then((r) => r?.value?.close?.()).catch(() => {});
    try { s.it?.return?.(); } catch {} try { s.input?.dispose?.(); } catch {} if (s.v) { s.v.removeAttribute('src'); s.v.load(); s.v.remove(); }
  }
  dispose() { for (const id of [...this.sinks.keys()]) this.drop(id); for (const c of [...S.project?.main || [], ...S.project?.ovl || []]) { const s = this.sizes.get(c.id); if (s && s !== 1600 && s !== 600) dropImage(c.mid, s); } const b = this.sizes.get('back'); if (b && b !== 1600 && b !== 600) dropImage(S.project?.bg.mid, b); holdImages(false); }
}

async function mixAudio(T) {
  const items = audioItems(); if (!items.length) return null;
  const bufs = new Map(); await Promise.all([...new Set(items.map((x) => x.mid))].map(async (m) => bufs.set(m, await getAudioBuffer(m))));
  return [...bufs.values()].some(Boolean) ? render(items, (mid) => bufs.get(mid), 0, T, T) : null;
}
const TMP = 'corte-export.mp4';
export const dropTemp = async () => { try { await (await navigator.storage.getDirectory()).removeEntry(TMP); } catch {} }; // la exportación anterior no se queda ocupando sitio
async function openTarget() {
  try {
    const root = await navigator.storage.getDirectory();
    const fh = await root.getFileHandle(TMP, { create: true });
    if (!fh.createWritable) throw new Error('sin createWritable');
    const w = await fh.createWritable();
    return { target: new MB.StreamTarget(w, { chunked: true }), file: async () => fh.getFile(), fast: false };
  } catch { const t = new MB.BufferTarget(); return { target: t, file: async () => new Blob([t.buffer], { type: 'video/mp4' }), fast: 'in-memory' }; }
}

// ---------- interfaz de progreso ----------
let cancelled = false;
function progressUI(title) {
  const ex = $('#exp'); ex.innerHTML = ''; ex.classList.add('on'); cancelled = false;
  const r = 58, C = 2 * Math.PI * r;
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ring.setAttribute('viewBox', '0 0 132 132'); ring.setAttribute('class', 'ring');
  ring.innerHTML = `<circle cx="66" cy="66" r="${r}" /><circle id="xr" cx="66" cy="66" r="${r}" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" transform="rotate(-90 66 66)"/>`;
  const pc = h('div', { class: 'big' }, '0 %'), sub = h('div', { class: 'mut' }, title), eta = h('div', { class: 'mut', style: { fontSize: '13px' } }, 'Preparando…');
  ex.append(h('div', { class: 'wrap' }, ring, pc, sub, eta, h('div', { class: 'note' }, 'Deja la app abierta y la pantalla encendida.')),
    h('button', { class: 'btn', onclick: () => { cancelled = true; eta.textContent = 'Cancelando…'; } }, 'Cancelar'));
  const t0 = performance.now(), arc = ring.querySelector('#xr'); let at = 0;
  return {
    set(f, msg) { const n = performance.now(); if (!msg && n - at < 250) return; at = n; pc.textContent = Math.floor(f * 100) + ' %'; arc.setAttribute('stroke-dashoffset', String(C * (1 - f))); if (msg) eta.textContent = msg; else if (f > 0.02) { const left = ((performance.now() - t0) / f) * (1 - f) / 1000; eta.textContent = 'Quedan ≈ ' + (left > 90 ? Math.round(left / 60) + ' min' : Math.max(1, Math.round(left)) + ' s'); } },
    close() { ex.classList.remove('on'); ex.innerHTML = ''; },
  };
}
const safeName = (s) => (s || 'video').normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60) || 'video';

export async function runExport(cfg) {
  const p = S.project, T = projDur();
  let [W, H] = canvasSize(p.ratio, cfg.res), fps = cfg.fps, codec = cfg.codec;
  await loadMB();
  if (cfg.direct && MB && (await runDirect(p, T))) return;
  if ([...p.main, ...p.ovl].some((c) => c.mid && S.media.get(c.mid)?.blind)) return toast('Este navegador no puede leer uno de los vídeos (HEVC): solo se puede exportar con «Copia directa». Desde el iPhone se exporta sin límites.', 7000);
  if (typeof VideoEncoder === 'undefined' || !MB) return runRealtime(cfg, W, H);
  let vb = videoBitrate(W, H, fps, cfg.q, codec, cfg.mbps);
  const fits = () => MB.canEncodeVideo(codec, { width: W, height: H, frameRate: fps, quality: new MB.Quality({ bitrate: vb }) }).catch(() => false);
  if (codec === 'hevc' && !(await fits())) { codec = 'avc'; vb = videoBitrate(W, H, fps, cfg.q, codec, cfg.mbps); toast('HEVC no disponible: uso H.264'); }
  while (!(await fits())) { // se baja lo mínimo: primero el bitrate, luego los fotogramas, luego la resolución
    if (vb > 50e6) { vb = 50e6; continue; }
    if (fps > 30) { fps = 30; vb = videoBitrate(W, H, fps, cfg.q, codec, cfg.mbps); toast('Este dispositivo no puede con tantos fotogramas a esta resolución: exporto a 30 fps', 4500); continue; }
    const lower = RES.map((r) => r[0]).filter((r) => r < Math.min(W, H)).pop();
    if (!lower) return toast('Este navegador no puede codificar vídeo');
    [W, H] = canvasSize(p.ratio, lower); vb = videoBitrate(W, H, fps, cfg.q, codec, cfg.mbps); toast(`Resolución reducida a ${lower}p por el dispositivo`);
  }
  const N = Math.max(1, Math.round(T * fps));
  const ui = progressUI(`${W} × ${H} · ${fps} fps · ${codec === 'hevc' ? 'HEVC' : 'H.264'}`);
  let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch {}
  const src = new ExportSource(W, H, fps, N, cfg.mode);
  let output = null;
  try {
    ui.set(0, 'Preparando imágenes y sonido…');
    const [audio] = await Promise.all([mixAudio(T), loadFonts(p.ovl.filter((o) => o.type === 'text')), src.photos(),
      ...p.ovl.filter((o) => o.type === 'song' && o.artMid).map((o) => warmImage(o.artMid, 600))]);
    const { acodec, abr } = await audioCodec(audio);
    const tgt = await openTarget();
    output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: tgt.fast }), target: tgt.target });
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d', { alpha: false });
    const vsrc = new MB.CanvasSource(canvas, { codec, quality: new MB.Quality({ bitrate: vb }), keyFrameInterval: 1, latencyMode: 'quality' });
    output.addVideoTrack(vsrc, { frameRate: fps });
    let asrc = null;
    if (audio && acodec) { asrc = new MB.AudioBufferSource({ codec: acodec, quality: new MB.Quality({ bitrate: abr }) }); output.addAudioTrack(asrc); }
    output.setMetadataTags?.({ title: p.name, comment: 'Editado con Corte' });
    await output.start();
    const sound = asrc ? asrc.add(audio).then(() => asrc.close()) : null; sound?.catch(() => {}); // el sonido se codifica a la vez que la imagen
    src.plan(); let last = null;
    for (let i = 0; i < N; i++) {
      if (cancelled) throw new Error('cancelado');
      await src.prepare(i);
      const t = (i + 0.5) / fps, st = frameState(t), key = st.dyn || st.vids.length ? null : st.key;
      if (key === null || key !== last) drawFrame(ctx, W, H, t, src); last = key; // si nada se mueve, vale el fotograma anterior
      await vsrc.add(i / fps, 1 / fps); ui.set(i / N);
    }
    vsrc.close(); await sound; ui.set(1, 'Finalizando el archivo…');
    await output.finalize();
    const raw = await tgt.file(), name = `${safeName(p.name)} ${W > H ? H : W}p${fps}.mp4`;
    const file = new File([raw], name, { type: 'video/mp4' });
    ui.close(); showResult(file, { W, H, fps, codec, vb, acodec, abr });
  } catch (e) {
    console.error(e); try { await output?.cancel(); } catch {}
    ui.close(); if (!cancelled) toast('La exportación falló: ' + (e.message || e) + '. Prueba con menos resolución o en modo compatible.', 6000);
  } finally { src.dispose(); try { lock?.release(); } catch {} }
}

async function audioCodec(audio) {
  if (audio) for (const [c, br] of [['aac', 320e3], ['aac', 256e3], ['aac', 192e3], ['opus', 192e3]]) if (await MB.canEncodeAudio(c, { numberOfChannels: 2, sampleRate: RATE, bitrate: br }).catch(() => false)) return { acodec: c, abr: br };
  if (audio) toast('Este navegador no puede codificar audio: se exportará sin sonido');
  return { acodec: null, abr: 0 };
}
// ---------- copia directa ----------
async function runDirect(p, T) {
  const d = directClip(), a = d && (await directStart(d).catch(() => null)); if (!a) return false;
  const { c, rec } = d, { input, vt, sink, k } = a, ui = progressUI(`${rec.w} × ${rec.h} · copia directa`); let output = null;
  try {
    const audio = await mixAudio(T), { acodec, abr } = await audioCodec(audio), tgt = await openTarget();
    output = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: tgt.fast }), target: tgt.target });
    const vsrc = new MB.EncodedVideoPacketSource(vt.codec); output.addVideoTrack(vsrc, { rotation: vt.rotation });
    let asrc = null; if (acodec) { asrc = new MB.AudioBufferSource({ codec: acodec, quality: new MB.Quality({ bitrate: abr }) }); output.addAudioTrack(asrc); }
    output.setMetadataTags?.({ title: p.name, comment: 'Editado con Corte' }); await output.start();
    const sound = asrc ? asrc.add(audio).then(() => asrc.close()) : null; sound?.catch(() => {});
    const cfg = await vt.getDecoderConfig(), whole = c.out >= rec.dur - 0.02, base = c.in <= 0.02 ? Math.min(0, k.timestamp) : k.timestamp; let past = 0;
    for await (const q of sink.packets(k)) {
      if (cancelled) throw new Error('cancelado');
      if (!whole && q.timestamp >= c.out - 1e-3) { if (q.type === 'key' || ++past > 1) break; } // incluye el último fotograma del que dependen los anteriores
      await vsrc.add(q.clone({ timestamp: Math.max(0, q.timestamp - base) }), { decoderConfig: cfg }); ui.set(Math.min(0.99, (q.timestamp - c.in) / T));
    }
    vsrc.close(); await sound; ui.set(1, 'Finalizando el archivo…'); await output.finalize();
    const file = new File([await tgt.file()], `${safeName(p.name)} original.mp4`, { type: 'video/mp4' });
    ui.close(); showResult(file, { W: rec.w, H: rec.h, fps: Math.round(rec.fps || 30), codec: vt.codec, direct: true, acodec, abr }); return true;
  } catch (e) {
    console.warn('la copia directa no ha podido terminar', e); try { await output?.cancel(); } catch {} ui.close(); return cancelled; // si falla, se exporta de la forma normal
  } finally { input.dispose?.(); }
}

// ---------- alternativa en tiempo real (navegadores sin WebCodecs) ----------
async function runRealtime(cfg, W, H) {
  const p = S.project, T = projDur();
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return toast('Tu navegador no puede exportar vídeo. Actualiza iOS a la versión 26 o superior.');
  const mime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const ui = progressUI(`${W} × ${H} · modo compatible (tiempo real)`);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d', { alpha: false });
  await loadFonts(p.ovl.filter((o) => o.type === 'text'));
  const stream = canvas.captureStream(cfg.fps), actx = ac(); await actx.resume();
  const dest = actx.createMediaStreamDestination(), items = audioItems(), comp = mayClip(items) ? makeMaster(actx, dest) : dest, view = Object.create(previewSource, { still: { value: null }, maxSide: { value: 4096 } });
  for (const it of items) await getAudioBuffer(it.mid);
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: videoBitrate(W, H, cfg.fps, cfg.q, 'avc', cfg.mbps), audioBitsPerSecond: 256000 });
  const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  syncVideos(0, false); await Promise.all(p.ovl.filter((o) => o.artMid).map((o) => warmImage(o.artMid, 600))); await new Promise((r) => setTimeout(r, 600));
  const at = actx.currentTime + 0.3; const nodes = schedule(actx, comp, items, 0, T, at, (mid) => S.media.get(mid)?._ab);
  rec.start(250);
  await new Promise((res) => {
    const tick = () => {
      const t = actx.currentTime - at;
      if (cancelled || t >= T) return res();
      if (t >= 0) { syncVideos(t, true); drawFrame(ctx, W, H, t, view); ui.set(t / T); } else drawFrame(ctx, W, H, 0, view);
      requestAnimationFrame(tick);
    }; tick();
  });
  rec.stop(); nodes.forEach((n) => { try { n.stop(); } catch {} }); syncVideos(viewT(), false); await done;
  ui.close(); if (cancelled) return;
  const type = (mime || 'video/mp4').split(';')[0];
  showResult(new File(chunks, `${safeName(p.name)}.${type.includes('webm') ? 'webm' : 'mp4'}`, { type }), { W, H, fps: cfg.fps, codec: 'tiempo real' });
}

// ---------- resultado ----------
function showResult(file, m) {
  const ex = $('#exp'); ex.innerHTML = ''; ex.classList.add('on'); ex.classList.toggle('song', !!S.project?.song);
  const url = URL.createObjectURL(file);
  const v = h('video', { src: url, controls: true, playsinline: true, loop: true });
  const canShare = !IN_CLAUDE && matchMedia('(pointer: coarse)').matches && !!(navigator.canShare && navigator.canShare({ files: [file] })); // en ordenador, descarga directa
  const viaClaude = IN_CLAUDE && typeof window.claude?.use === 'function';
  const saveClaude = async () => {
    const d = await window.claude.use('downloads'); if (!d) return toast('Guardar no está disponible aquí');
    try { await d.save({ filename: file.name, data: file }); toast('Elige «Guardar vídeo» para tenerlo en Fotos', 3500); }
    catch (e) { if (e && e.code === 'declined') return; toast(e && e.code === 'host_unavailable' ? 'Abre Corte en el navegador para guardar el vídeo' : 'No se pudo guardar: ' + ((e && e.message) || e)); }
  };
  const save = async () => { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('No se pudo abrir el menú de compartir'); } };
  const song = S.project?.song, two = canShare || viaClaude, a = h('a', { href: url, download: file.name, class: 'btn wide' + (two ? '' : ' main'), style: { textDecoration: 'none', color: two ? 'inherit' : '' } }, 'Descargar');
  const leave = () => { v.pause(); v.removeAttribute('src'); v.load(); setTimeout(() => URL.revokeObjectURL(url), 60e3); ex.classList.remove('on'); ex.replaceChildren(); };
  ex.append(h('div', { class: 'wrap' }, v, h('div', {}, h('b', { style: { fontSize: '18px' } }, 'Vídeo listo'), h('div', { class: 'mut', style: { fontSize: '13px', marginTop: '4px' } },
    [`${m.W} × ${m.H}`, `${m.fps} fps`, m.direct ? 'imagen original' : m.vb ? Math.round(m.vb / 1e6) + ' Mbps' : null, m.codec === 'avc' ? null : m.codec === 'hevc' ? 'HEVC' : m.codec, fmtBytes(file.size)].filter(Boolean).join(' · ')))),
  song ? h('div', { class: 'xnext' }, h('b', {}, `Ahora, «${song.title}» entera`), steps(two ? 'Guarda el vídeo en Fotos.' : 'Descarga el vídeo y pásalo al móvil.', 'En Edits, crea un proyecto con él, toca Audio y pega el nombre de la canción.', 'Deslízala hasta tu parte y expórtalo o compártelo en Instagram.')) : '',
  h('div', { class: 'acts' }, viaClaude ? btn('Guardar vídeo', saveClaude, 'main wide') : canShare ? btn('Guardar o compartir', save, 'main wide') : '', viaClaude || (song && canShare) ? '' : a, song ? btn('Copiar el nombre y abrir Edits', () => toEdits(song), 'wide') : '', btn('Volver al editor', leave, 'wide')),
  two && !song ? h('div', { class: 'note', style: { textAlign: 'center', margin: '10px 0 0' } }, 'Elige «Guardar vídeo» para tenerlo en Fotos.') : '');
}
