// Barra de herramientas contextual, acciones de edición, gestos sobre la vista previa y cabecera.
import { S, bus, $, h, icon, touch, changed, select, findSel, layoutMain, activeMain, projDur, mainEnd, ovDur, clamp, toast, promptDlg, mkClip, mkOverlayMedia, mkAudio, uid, undo, redo, fmt, nearestRatio, busy } from './core.js';
import { openSheet, closeSheet, sheetOpen } from './kit.js';
import * as P from './panels.js';
import { boxOf, inBox } from './render.js';
import { PV, viewT, pause, toggle, seek, requestDraw, previewSource } from './player.js';
import { TL, fitZoom, zoomBy } from './timeline.js';
import { importFiles, grabFrame, loadMB } from './media.js';
import { openMusic, openFragment, pickAudioFile } from './music.js';
import { openExport } from './export.js';

export const UI = { onBack: null };
const T = (ic, label, fn, cls) => ({ ic, label, fn, cls });

export function initUI() {
  $('#bPlay').onclick = () => toggle();
  $('#bUndo').onclick = () => { pause(); undo(); };
  $('#bRedo').onclick = () => { pause(); redo(); };
  $('#eExport').onclick = $('#eRes').onclick = () => S.project && openExport();
  $('#eBack').onclick = () => UI.onBack && UI.onBack();
  $('#eName').onclick = async () => { if (!S.project) return; const n = await promptDlg('Nombre del proyecto', S.project.name); if (n && S.project) { touch(); S.project.name = n; changed(); } };
  $('#scrim').onclick = () => closeSheet();
  $('#shX').onclick = () => closeSheet();
  TL.onTapAdd = addMain; TL.onTapTransition = (i) => P.transitionPanel(i);
  bus.on('select', () => { if (sheetOpen()) closeSheet(); renderTools(); requestDraw(); });
  bus.on('change', () => { renderTools(); updateHeader(); updateTime(); });
  bus.on('time', updateTime);
  bus.on('play', () => { const b = $('#bPlay'); b.innerHTML = ''; b.append(icon(S.playing ? 'pause' : 'play')); });
  bus.on('drawn', updateSelBox);
  bus.on('toast', (m) => toast(m, 6500));
  initStageGestures(); initKeys();
}
export function updateHeader() {
  if (!S.project) return; const n = $('#eName'); if (n.textContent !== S.project.name) n.textContent = S.project.name;
  $('#bUndo').disabled = !S.hist.length; $('#bRedo').disabled = !S.fut.length;
}
let tNow = null, tAll = null, tTxt = '';
function updateTime() {
  if (!S.project) return; const a = fmt(S.t), b = fmt(projDur()); if (a + b === tTxt) return; tTxt = a + b;
  if (!tNow) { const e = $('#eTime'); e.textContent = ''; tNow = document.createElement('b'); tAll = document.createTextNode(''); e.append(tNow, tAll); }
  tNow.textContent = a; tAll.data = ' / ' + b;
}

// ---------- herramientas ----------
function rootTools() {
  return [T('plus', 'Añadir', addMain), T('music', 'Música', () => openMusic()), T('audio', 'Audio', audioMenu), T('text', 'Texto', P.addText),
    T('sticker', 'Stickers', P.stickerPanel), T('layer', 'Superponer', addOverlay), T('filter', 'Filtros', () => withMain(P.filterPanel)),
    T('adj', 'Ajustes', () => withMain(P.adjustPanel)), T('ratio', 'Formato', P.ratioPanel), T('canvas', 'Lienzo', P.bgPanel)];
}
function mainTools(c) {
  const v = c.kind === 'video', L = S.project.main, i = L.indexOf(c);
  return [T('split', 'Dividir', split), v && T('speed', 'Velocidad', P.speedPanel), v && T('vol', 'Volumen', P.volumePanel), !v && T('clock', 'Duración', P.durationPanel),
    !v && T('zoom', 'Zoom lento', P.kbPanel), T('anim', 'Animación', P.animPanel), T('filter', 'Filtros', P.filterPanel), T('adj', 'Ajustes', P.adjustPanel),
    i < L.length - 1 && T('trans', 'Transición', () => P.transitionPanel(findSel().i)), T('crop', 'Encuadre', P.transformPanel), v && T('freeze', 'Congelar', freeze),
    v && T('extract', 'Extraer audio', () => P.extractAudio(findSel().item)), T('dup', 'Duplicar', duplicate), i > 0 && T('left', 'Mover', () => moveMain(-1)),
    i < L.length - 1 && T('right', 'Mover', () => moveMain(1)), T('trash', 'Eliminar', remove, 'danger')].filter(Boolean);
}
function ovlTools(o) {
  const order = [T('up', 'Al frente', () => zorder(1)), T('dn', 'Atrás', () => zorder(-1))];
  if (o.type === 'text') return [T('edit', 'Editar', () => P.textPanel()), T('anim', 'Animación', P.animPanel), T('crop', 'Posición', P.transformPanel), T('split', 'Dividir', split), T('dup', 'Duplicar', duplicate), ...order, T('trash', 'Eliminar', remove, 'danger')];
  if (o.type === 'media') { const v = o.kind === 'video'; return [T('split', 'Dividir', split), v && T('speed', 'Velocidad', P.speedPanel), v && T('vol', 'Volumen', P.volumePanel), T('anim', 'Animación', P.animPanel), T('filter', 'Filtros', P.filterPanel), T('adj', 'Ajustes', P.adjustPanel), T('crop', 'Encuadre', P.transformPanel), T('layer', 'Opacidad', P.opacityPanel), T('dup', 'Duplicar', duplicate), ...order, T('trash', 'Eliminar', remove, 'danger')].filter(Boolean); }
  return [T('anim', 'Animación', P.animPanel), T('crop', 'Posición', P.transformPanel), T('layer', 'Opacidad', P.opacityPanel), T('dup', 'Duplicar', duplicate), ...order, T('trash', 'Eliminar', remove, 'danger')];
}
function audTools() {
  return [T('split', 'Dividir', split), T('vol', 'Volumen', P.volumePanel), T('music', 'Fragmento', () => { const m = S.media.get(findSel().item.mid); if (m) openFragment(m, { editId: findSel().item.id }); }), T('speed', 'Velocidad', P.speedPanel),
    T('scissors', 'Ajustar al vídeo', P.fitAudioToVideo), T('dup', 'Duplicar', duplicate), T('trash', 'Eliminar', remove, 'danger')];
}
let lastSelId = undefined, toolSig = '';
export function renderTools() {
  const bar = $('#tools'); if (!S.project) return;
  const f = findSel(), sig = !f ? 'root' : [f.item.id, f.k, f.i, f.list.length].join(); if (sig === toolSig) return; toolSig = sig; // la barra solo se rehace si cambian sus botones
  const sl = bar.scrollLeft, same = lastSelId === (S.sel && S.sel.id); lastSelId = S.sel && S.sel.id; bar.innerHTML = '';
  const s = f; const list = !s ? rootTools() : s.k === 'main' ? mainTools(s.item) : s.k === 'ovl' ? ovlTools(s.item) : audTools(s.item);
  if (s) bar.append(h('button', { class: 'tool back', 'aria-label': 'Volver', onclick: () => select(null) }, icon('back')));
  for (const t of list) bar.append(h('button', { class: 'tool' + (t.cls ? ' ' + t.cls : ''), onclick: () => { if (!S.project) return; pause(); t.fn(); } }, icon(t.ic), h('span', {}, t.label)));
  if (same) bar.scrollLeft = sl;
}
function withMain(fn) {
  const am = activeMain(S.t); if (!am) return toast('Añade un vídeo o foto primero');
  select({ k: 'main', id: (am.b && am.p > 0.5 ? am.b : am.a).c.id }); fn();
}

// ---------- acciones ----------
export function pickFiles(accept = 'video/*,image/*', multiple = true) {
  return new Promise((res) => { const f = $('#fMedia'); f.value = ''; f.accept = accept; f.multiple = multiple; f.onchange = () => res([...f.files]); f.oncancel = () => res([]); f.click(); });
}
// importa y devuelve los archivos solo si, al terminar, sigues en el mismo proyecto
async function bring(files) {
  const id = S.project.id; busy('Importando…'); let recs = []; try { recs = await importFiles(files); } finally { busy(null); }
  return S.project && S.project.id === id ? recs : [];
}
function infoLine(r) { return r.kind === 'video' ? `${r.w}×${r.h}${r.fps ? ' · ' + Math.round(r.fps) + ' fps' : ''}${r.bitrate ? ' · ' + Math.round(r.bitrate / 1e6) + ' Mbps' : ''}${r.hdr ? ' · HDR' : ''}` : `${r.w}×${r.h}`; }
const FPS = [24, 25, 30, 50, 60];
export async function addMain(given) {
  if (!S.project) return; pause(); loadMB();
  const files = Array.isArray(given) ? given : await pickFiles(); if (!files.length || !S.project) return;
  const recs = await bring(files), vis = recs.filter((r) => r.kind !== 'audio'); if (!recs.length) return;
  touch(); const p = S.project, wasEmpty = !p.main.length;
  if (wasEmpty && vis[0]) { // el proyecto toma el formato y los fotogramas por segundo del primer archivo
    p.ratio = nearestRatio(vis[0].w, vis[0].h); const f = vis.find((r) => r.fps)?.fps; if (f) p.exp.fps = FPS.reduce((b, x) => (Math.abs(x - f) < Math.abs(b - f) ? x : b));
  }
  let idx = p.main.length; const am = activeMain(S.t); if (am && !wasEmpty) idx = p.main.indexOf(am.a.c) + 1;
  p.main.splice(idx, 0, ...vis.map((r) => mkClip(r)));
  for (const r of recs.filter((r) => r.kind === 'audio')) p.aud.push(mkAudio(r, 0));
  changed(); if (wasEmpty) { fitZoom(); seek(0); }
  if (vis[0] && recs.length === files.length && !recs.some((r) => r.blind)) toast(`Importado ${vis.length > 1 ? vis.length + ' archivos · ' : ''}${infoLine(vis[0])}`, 3200);
}
async function addOverlay() {
  pause(); const files = await pickFiles('video/*,image/*', false); if (!files.length || !S.project) return;
  const [r] = await bring(files); if (!r || r.kind === 'audio') return;
  touch(); const o = mkOverlayMedia(r, 0), at = P.placeAt(ovDur(o)); o.start = at.start; if (at.dur < ovDur(o)) o.out = at.dur;
  S.project.ovl.push(o); changed(); select({ k: 'ovl', id: o.id });
}
function audioMenu() {
  openSheet('Audio', (b) => {
    const row = (ic, t, d, fn) => h('button', { class: 'it', style: { width: '100%', textAlign: 'left' }, onclick: () => { closeSheet(); fn(); } }, h('div', { class: 'art' }, icon(ic)), h('div', { class: 'tx' }, h('b', {}, t), h('span', {}, d)));
    b.append(h('div', { class: 'list' },
      row('music', 'Buscar música', 'Canciones populares y música sin copyright', () => openMusic()),
      row('file', 'Importar de Archivos', 'MP3, M4A, WAV…', () => pickAudioFile()),
      row('mic', 'Grabar voz en off', 'Se coloca en el cabezal', P.voicePanel),
      row('extract', 'Extraer audio del clip', 'Separa el sonido del vídeo en su pista', () => { const am = activeMain(S.t); if (am && am.a.c.kind === 'video') P.extractAudio(am.a.c); else toast('Coloca el cabezal sobre un vídeo'); })));
  });
}
function split() {
  let s = findSel(); if (!s) { const am = activeMain(S.t); if (am) select({ k: 'main', id: am.a.c.id }); s = findSel(); } if (!s) return; // sin nada elegido, el clip del cabezal
  const it = s.item, t = S.t;
  if (s.k === 'main') {
    const e = layoutMain().find((x) => x.c.id === it.id); const local = t - e.start;
    if (local < 0.1 || local > e.d - 0.1) return toast('Coloca el cabezal dentro del clip');
    touch(); const b = { ...JSON.parse(JSON.stringify(it)), id: uid() };
    if (it.kind === 'image') { b.out = it.out - local; it.out = local; } else { const cut = it.in + local * it.speed; b.in = cut; it.out = cut; }
    b.anIn = 'none'; it.anOut = 'none'; b.tr = { ...it.tr }; it.tr = { type: 'none', dur: 0.5 }; b.fadeIn = 0; it.fadeOut = 0;
    s.list.splice(s.i + 1, 0, b);
  } else {
    const st = it.start, d = s.k === 'ovl' ? ovDur(it) : it.dur, local = t - st;
    if (local < 0.1 || local > d - 0.1) return toast('Coloca el cabezal dentro del elemento');
    touch(); const b = { ...JSON.parse(JSON.stringify(it)), id: uid(), start: t };
    if (s.k === 'aud') { b.in = it.in + local * (it.speed || 1); b.dur = d - local; it.dur = local; b.fadeIn = 0; it.fadeOut = 0; }
    else if (it.type === 'media') { const sp = it.kind === 'image' ? 1 : it.speed; if (it.kind === 'image') { b.out = it.out - local; it.out = local; } else { b.in = it.in + local * sp; it.out = b.in; } }
    else { b.dur = d - local; it.dur = local; }
    s.list.splice(s.i + 1, 0, b);
  }
  changed(); toast('Dividido', 900);
}
function duplicate() {
  const s = findSel(); if (!s) return; touch();
  const b = { ...JSON.parse(JSON.stringify(s.item)), id: uid() };
  if (s.k === 'ovl') b.start = s.item.start + ovDur(s.item);
  if (s.k === 'aud') b.start = s.item.start + s.item.dur;
  if (s.k === 'main') s.item.tr = { type: 'none', dur: 0.5 }; // la transición se queda en la salida de la copia
  if (s.k === 'ovl' && mainEnd() && b.start + ovDur(b) > mainEnd() + 0.05) { b.start = s.item.start; b.x = clamp((b.x || 0) + 0.04, -1.5, 1.5); b.y = clamp((b.y || 0) + 0.04, -1.5, 1.5); } // sin sitio detrás: al lado, para no alargar el vídeo
  s.list.splice(s.i + 1, 0, b); changed(); select({ k: s.k, id: b.id });
}
function remove() { const s = findSel(); if (!s) return; touch(); s.list.splice(s.i, 1); select(null); changed(); }
function moveMain(d) {
  const s = findSel(); if (!s || s.k !== 'main') return; const j = s.i + d; if (j < 0 || j >= s.list.length) return;
  touch(); [s.list[s.i], s.list[j]] = [s.list[j], s.list[s.i]]; changed();
  const e = layoutMain().find((x) => x.c.id === s.item.id); if (e) seek(e.start + 0.01);
}
function zorder(d) {
  const s = findSel(); if (!s || s.k !== 'ovl') return; const j = clamp(s.i + d, 0, s.list.length - 1); if (j === s.i) return;
  touch(); const [x] = s.list.splice(s.i, 1); s.list.splice(j, 0, x); changed();
}
async function freeze() {
  const s0 = findSel(); if (!s0 || s0.k !== 'main' || s0.item.kind !== 'video') return;
  const id = s0.item.id, e = layoutMain().find((x) => x.c.id === id), local = clamp(S.t - e.start, 0, e.d);
  busy('Capturando fotograma…');
  try {
    const img = await grabFrame(S.media.get(s0.item.mid), s0.item.in + local * s0.item.speed), s = findSel({ k: 'main', id }); if (!s) return;
    const c = s.item; touch(); const still = { ...mkClip(img), out: 2, fit: c.fit, x: c.x, y: c.y, scale: c.scale, rot: c.rot, flip: c.flip, op: c.op ?? 1, filter: c.filter, fint: c.fint, adj: { ...c.adj } };
    if (local > 0.1 && local < e.d - 0.1) {
      const b = { ...JSON.parse(JSON.stringify(c)), id: uid(), in: c.in + local * c.speed, anIn: 'none', fadeIn: 0 };
      Object.assign(c, { out: b.in, anOut: 'none', fadeOut: 0, tr: { type: 'none', dur: 0.5 } }); s.list.splice(s.i + 1, 0, still, b);
    } else if (local <= 0.1) s.list.splice(s.i, 0, still);
    else { still.tr = c.tr; c.tr = { type: 'none', dur: 0.5 }; s.list.splice(s.i + 1, 0, still); }
    changed(); toast('Fotograma congelado (2 s)');
  } catch (err) { console.error(err); toast('No se pudo capturar el fotograma'); } finally { busy(null); }
}

// ---------- vista previa: selección, arrastre, pellizco y giro ----------
function canvasPt(cx, cy) { const r = PV.canvas.getBoundingClientRect(); return { x: ((cx - r.left) * PV.W) / r.width, y: ((cy - r.top) * PV.H) / r.height }; }
function boxFor(s) {
  if (!s || s.k === 'aud') return null; const it = s.item, t = viewT();
  if (s.k === 'ovl') { if (t < it.start || t >= it.start + ovDur(it)) return null; return boxOf(PV.ctx, it, PV.W, PV.H, it.type === 'media' ? previewSource.frame(it) : null); }
  const am = activeMain(t); if (!am || (am.a.c.id !== it.id && (!am.b || am.b.c.id !== it.id))) return null;
  const fr = previewSource.frame(it); if (!fr) return null; const b = boxOf(PV.ctx, it, PV.W, PV.H, fr);
  return b;
}
function hitAt(x, y) {
  const p = S.project, t = viewT(); if (!p || x < 0 || y < 0 || x > PV.W || y > PV.H) return null; // fuera del lienzo: no hay nada
  for (let i = p.ovl.length - 1; i >= 0; i--) { const o = p.ovl[i]; if (t < o.start || t >= o.start + ovDur(o)) continue; const b = boxOf(PV.ctx, o, PV.W, PV.H, o.type === 'media' ? previewSource.frame(o) : null); if (b && inBox(b, x, y)) return { k: 'ovl', id: o.id }; }
  const am = activeMain(t); return am ? { k: 'main', id: am.a.c.id } : null;
}
function updateSelBox() {
  const sb = $('#selbox'), s = findSel(), b = !S.playing && boxFor(s);
  if (!b) { sb.style.display = 'none'; return; }
  const st = $('#stage').getBoundingClientRect(), cr = PV.canvas.getBoundingClientRect(), k = cr.width / PV.W;
  const w = b.w * k, hh = b.h * k;
  Object.assign(sb.style, { display: 'block', width: w + 'px', height: hh + 'px', left: cr.left - st.left + b.cx * k - w / 2 + 'px', top: cr.top - st.top + b.cy * k - hh / 2 + 'px', transform: `rotate(${b.rot || 0}deg)` });
}
function initStageGestures() {
  const st = $('#stage'), pts = new Map(); let g = null, lastTap = 0;
  const vg = h('i', { class: 'gd v' }), hg = h('i', { class: 'gd h' }); st.append(vg, hg);
  const guides = (on, it) => { const r = PV.canvas.getBoundingClientRect(), q = st.getBoundingClientRect(); vg.style.cssText = on && !it.x ? `display:block;left:${r.left - q.left + r.width / 2}px;top:${r.top - q.top}px;height:${r.height}px` : ''; hg.style.cssText = on && !it.y ? `display:block;top:${r.top - q.top + r.height / 2}px;left:${r.left - q.left}px;width:${r.width}px` : ''; };
  const begin = (mode) => {
    const s = findSel(), it = s && s.k !== 'aud' ? s.item : null; if (!it) return null;
    return { it, mode, x: it.x || 0, y: it.y || 0, scale: it.scale || 1, rot: it.rot || 0, on: false };
  };
  const angle = (from, turn) => { // al girar se detiene en los ángulos rectos y en el que ya tenía
    let r = ((from + turn + 540) % 360) - 180; for (const s of [0, 90, -90, 180, -180, from]) if (Math.abs(r - s) < 5) r = s; return r;
  };
  st.addEventListener('pointerdown', (e) => {
    if (!S.project || e.button) return; try { st.setPointerCapture(e.pointerId); } catch {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    if (pts.size === 1) {
      const p = canvasPt(e.clientX, e.clientY), s = findSel(), b = boxFor(s);
      if (b && e.target.closest?.('#selbox')) { // una esquina: cambia el tamaño y gira desde el centro
        const r = PV.canvas.getBoundingClientRect(), k = r.width / PV.W, cx = r.left + b.cx * k, cy = r.top + b.cy * k, d0 = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (d0 > Math.hypot(b.w, b.h) * k * 0.31) { g = Object.assign(begin('corner'), { cx, cy, d0: Math.max(8, d0), a0: Math.atan2(e.clientY - cy, e.clientX - cx) }); return; } // en elementos pequeños, el centro sigue sirviendo para moverlos
      }
      if (!(b && inBox(b, p.x, p.y))) { g = { tapOnly: true, hit: hitAt(p.x, p.y) }; return; }
      g = begin('drag');
    } else if (pts.size === 2) {
      if (!g || g.tapOnly) g = begin('pinch'); if (!g) return;
      const [a, b] = [...pts.values()], it = g.it; Object.assign(g, { mode: 'pinch', d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), a0: Math.atan2(b.y - a.y, b.x - a.x), scale: it.scale || 1, rot: it.rot || 0, x: it.x || 0, y: it.y || 0, c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
    }
  });
  st.addEventListener('pointermove', (e) => {
    const q = pts.get(e.pointerId); if (!q) return; q.x = e.clientX; q.y = e.clientY;
    if (!g || g.tapOnly || !g.it) return;
    if (!g.on) { if (pts.size === 1 && Math.hypot(q.x - q.x0, q.y - q.y0) < (e.pointerType === 'mouse' ? 3 : 6)) return; pause(); g.it = findSel()?.item; if (!g.it) { g = null; return; } touch(); g.on = true; }
    const r = PV.canvas.getBoundingClientRect(), it = g.it;
    if (g.mode === 'drag' && pts.size === 1) {
      let nx = g.x + (q.x - q.x0) / r.width, ny = g.y + (q.y - q.y0) / r.height;
      if (Math.abs(nx) < 0.012) nx = 0; if (Math.abs(ny) < 0.012) ny = 0;
      it.x = clamp(nx, -1.5, 1.5); it.y = clamp(ny, -1.5, 1.5); guides(true, it); changed();
    } else if (g.mode === 'corner') {
      it.scale = clamp(g.scale * (Math.hypot(q.x - g.cx, q.y - g.cy) / g.d0), 0.05, 8); it.rot = angle(g.rot, ((Math.atan2(q.y - g.cy, q.x - g.cx) - g.a0) * 180) / Math.PI); changed();
    } else if (g.mode === 'pinch' && pts.size >= 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      it.scale = clamp(g.scale * (d / g.d0), 0.05, 8); it.rot = angle(g.rot, ((Math.atan2(b.y - a.y, b.x - a.x) - g.a0) * 180) / Math.PI);
      it.x = clamp(g.x + (c.x - g.c0.x) / r.width, -1.5, 1.5); it.y = clamp(g.y + (c.y - g.c0.y) / r.height, -1.5, 1.5); changed();
    }
  });
  const up = (e) => {
    const q = pts.get(e.pointerId); pts.delete(e.pointerId); guides(false);
    if (g && q && e.type === 'pointerup' && !g.on && !pts.size && Math.hypot(q.x - q.x0, q.y - q.y0) < 10) { // un toque
      if (g.tapOnly) select(g.hit); const s = findSel(), now = Date.now();
      if (now - lastTap < 380 && s && s.item.type === 'text') { lastTap = 0; P.textPanel(); } else lastTap = now;
    }
    if (!pts.size) g = null; else if (g && g.mode === 'pinch') { const [a] = [...pts.values()]; a.x0 = a.x; a.y0 = a.y; g.mode = 'drag'; g.x = g.it.x; g.y = g.it.y; }
  };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  st.addEventListener('gesturestart', (e) => e.preventDefault());
  st.addEventListener('wheel', (e) => { // rueda del ratón: tamaño de lo elegido
    e.preventDefault(); const s = findSel(); if (!s || s.k === 'aud' || !boxFor(s)) return; pause(); touch('rueda'); s.item.scale = clamp((s.item.scale || 1) * Math.exp(-e.deltaY / 500), 0.05, 8); changed();
  }, { passive: false });
}
const shown = (id) => { const m = $(id); return m.classList.contains('on') || m.style.display === 'flex'; };
function initKeys() {
  addEventListener('keydown', (e) => {
    const f = document.activeElement, slide = f?.type === 'range', k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
    if (!S.project || !shown('#editor') || shown('#modal') || shown('#exp') || (!slide && /INPUT|TEXTAREA|SELECT/.test(f?.tagName))) return;
    if (k === 'escape') { if (sheetOpen()) closeSheet(); else select(null); return; }
    if ($('#sheet').classList.contains('full') && sheetOpen()) return; // buscador de música a pantalla completa
    if (e.code === 'Space') { e.preventDefault(); toggle(); }
    else if (mod && (k === 'z' || k === 'y')) { e.preventDefault(); pause(); if (k === 'y' || e.shiftKey) redo(); else undo(); }
    else if (mod && k === 'd') { e.preventDefault(); duplicate(); }
    else if (mod && k === 'b') { e.preventDefault(); split(); }
    else if (mod || slide) return;
    else if (k === 'backspace' || k === 'delete') { if (findSel()) { e.preventDefault(); remove(); } }
    else if (k === 'arrowleft' || k === 'arrowright') { e.preventDefault(); pause(); seek(S.t + ((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 30 : 1)) / 30); }
    else if (k === 'home' || k === 'end') { e.preventDefault(); pause(); seek(k === 'home' ? 0 : projDur()); }
    else if (k === '+' || k === '-') zoomBy(k === '+' ? 1.25 : 0.8);
    else if (k === 's') split();
  });
}
