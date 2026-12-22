// Arranque, pantalla de inicio, proyectos y flujo rápido «Foto + canción».
import { S, bus, $, h, icon, newProject, saveProject, isEmpty, isBlank, db, toast, dialog, promptDlg, confirmDlg, fmt, changed, mkClip, busy, uid, idle, IN_CLAUDE } from './core.js';
import { loadMediaRecord, importFiles, loadMB, getAudioBuffer, releaseMedia, sweepMedia, savingMedia } from './media.js';
import { initPlayer, resizePreview, seek, pause, dropAllVideos, PV, requestDraw } from './player.js';
import { initTimeline, fitZoom } from './timeline.js';
import { initUI, renderTools, updateHeader, UI, addMain } from './ui.js';
import { openMusic, prefetchMusic } from './music.js';
import { dropTemp } from './export.js';
import { fontCss, clearCaches } from './render.js';
import { openSheet, closeSheet, pickFiles } from './kit.js';

function showView(id) { for (const v of document.querySelectorAll('.view')) v.classList.toggle('on', v.id === id); }

// ---------- proyectos ----------
function usedMids(p) {
  const s = new Set();
  for (const c of [...p.main, ...p.ovl]) for (const id of [c.mid, c.orig, c.artMid]) if (id) s.add(id); // orig: la foto antes de quitarle el fondo
  for (const a of p.aud) s.add(a.mid);
  if (p.bg.mid) s.add(p.bg.mid);
  return s;
}
// los proyectos de «Foto + canción» anteriores llevaban un acercamiento que nadie había pedido: se quita una vez
function cleanOld(p) {
  if (p.clean) return; p.clean = 1;
  if ('quick' in p && p.main.length && p.main.every((c, i) => c.kind !== 'image' || c.kb === (i % 2 ? 2 : 1))) for (const c of p.main) c.kb = 0;
  delete p.quick;
}
async function openProject(p) {
  cleanOld(p); p.ovl = p.ovl.filter((o) => !isBlank(o)); if (!p.kept && !isEmpty(p)) p.kept = true;
  const lost = [];
  await Promise.all([...usedMids(p)].map(async (id) => { let r = null; try { r = await loadMediaRecord(id); } catch { r = await loadMediaRecord(id).catch(() => null); } if (!r) lost.push(id); else if (r.meta?.artMid) loadMediaRecord(r.meta.artMid).catch(() => {}); }));
  if (S.project) return;
  if (lost.length) { // no se toca nada del proyecto guardado sin que lo decidas tú
    const ms = new Set(lost);
    if (ms.has(p.bg.mid)) p.bg = { mode: p.bg.mode === 'image' ? 'color' : p.bg.mode, color: p.bg.color };
    for (const c of [...p.main, ...p.ovl]) if (c.orig) { if (ms.has(c.orig)) delete c.orig; else if (ms.has(c.mid)) { c.mid = c.orig; delete c.orig; } } // con una de las dos versiones de la foto basta
    const n = p.main.filter((c) => ms.has(c.mid)).length + p.ovl.filter((o) => o.mid && ms.has(o.mid)).length + p.aud.filter((x) => ms.has(x.mid)).length;
    if (n && !(await confirmDlg('Faltan archivos', `${n > 1 ? n + ' elementos de este proyecto usan archivos que' : 'Un elemento de este proyecto usa un archivo que'} este navegador ya no conserva (suele pasar por falta de espacio). Si lo abres, se ${n > 1 ? 'quitarán' : 'quitará'} del montaje.`, 'Abrir sin ' + (n > 1 ? 'ellos' : 'él')))) { releaseMedia(); return; }
    p.main = p.main.filter((c) => !ms.has(c.mid)); p.ovl = p.ovl.filter((o) => !o.mid || !ms.has(o.mid)); p.aud = p.aud.filter((x) => !ms.has(x.mid));
  }
  start(p); fitZoom(); requestDraw();
}
// deja el editor listo con un proyecto
function start(p) {
  S.project = p; S.hist = []; S.fut = []; S.sel = null; S.t = 0; S.grab = false; PV.peek = null;
  showView('editor'); resizePreview(); updateHeader(); renderTools(); bus.emit('change'); seek(0); getReady();
}
// con el proyecto ya en pantalla: sonido, fuentes, exportador y música quedan preparados
function getReady() {
  idle(async () => {
    const p = S.project; if (!p) return; prefetchMusic(); fontCss(); await loadMB();
    for (const id of new Set([...p.aud, ...p.main.filter((c) => !c.mute), ...p.ovl].map((x) => x.mid))) { if (S.project !== p) return; const r = S.media.get(id); if (r && r.kind !== 'image' && !r._ab) { await getAudioBuffer(r); bus.emit('media', id); } }
  });
}
function snapshotThumb() {
  if (!PV.W) return null;
  try { const c = document.createElement('canvas'), k = 240 / Math.max(PV.W, PV.H); c.width = Math.round(PV.W * k); c.height = Math.round(PV.H * k); c.getContext('2d').drawImage(PV.canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); } catch { return null; }
}
async function goHome() {
  pause(); closeSheet(); if (!S.project) return showView('home');
  if (S.project.main.length) S.project.thumb = snapshotThumb();
  const p = S.project; dropAllVideos(); S.project = null; S.sel = null; S.hist = []; S.fut = []; releaseMedia(); clearCaches();
  busy(null); showView('home'); await saveProject(p); await renderHome(); tidy();
}
// con la app en reposo: fuera los archivos que ya no usa ningún proyecto
const tidy = () => idle(async () => { if (S.project) return; await savingMedia(); sweepMedia(async () => { const s = new Set(); for (const r of await db.all('proj')) for (const m of usedMids(r.data)) s.add(m); return s; }); }, 4000);
async function renderHome() {
  const list = $('#plist'), cards = [];
  let items = []; try { items = (await db.all('proj')).sort((a, b) => b.updated - a.updated); } catch {}
  // proyectos en blanco que se guardaban al cancelar la selección de archivos
  for (const it of items.filter((it) => isEmpty(it.data) && /^Proyecto \d/.test(it.name))) { items.splice(items.indexOf(it), 1); db.del('proj', it.id).catch(() => {}); }
  if (!items.length) { list.replaceChildren(h('div', { class: 'empty' }, h('div', { class: 'reel' }, h('b'), h('b'), h('i')), 'Tus proyectos aparecerán aquí')); return; }
  for (const it of items) cards.push(h('div', { class: 'pcard' },
    h('button', { class: 'th', 'aria-label': 'Abrir ' + it.name, style: { backgroundImage: it.thumb ? `url(${it.thumb})` : '' }, onclick: () => openProject(it.data) }, h('span', {}, fmt(it.dur || 0))),
    h('div', { class: 'cap' }, h('div', { class: 'nm' }, it.name), h('button', { class: 'ibtn mut', 'aria-label': 'Opciones de ' + it.name, onclick: () => projectMenu(it) }, icon('more')))));
  list.replaceChildren(...cards);
}
async function projectMenu(it) {
  const v = await dialog({ title: it.name, buttons: [{ label: 'Renombrar', value: 'ren' }, { label: 'Duplicar', value: 'dup' }, { label: 'Eliminar', value: 'del', danger: true }], cancel: true, stack: true });
  if (v === 'ren') { const n = await promptDlg('Nombre del proyecto', it.name); if (n) { it.data.name = n; it.data.kept = true; await saveProject(it.data); } }
  else if (v === 'dup') { const d = JSON.parse(JSON.stringify(it.data)); d.id = uid(); d.kept = true; d.name = it.name + ' (copia)'; d.updated = Date.now(); d.thumb = it.thumb; await saveProject(d); }
  else if (v === 'del') {
    if (!(await confirmDlg('¿Eliminar proyecto?', 'Se borrará el proyecto y sus archivos importados de esta app. Los originales de tu galería no se tocan.', 'Eliminar', true))) return;
    try { await db.del('proj', it.id); const keep = new Set(); for (const r of await db.all('proj')) for (const m of usedMids(r.data)) keep.add(m); for (const k of usedMids(it.data)) if (!keep.has(k)) { await db.del('media', k); await db.del('blob', k); S.media.delete(k); } } catch (e) { console.warn(e); toast('No se pudo eliminar el proyecto'); }
  }
  renderHome();
}

// ---------- flujos de inicio ----------
function newFlow(files) {
  start(newProject()); addMain(Array.isArray(files) ? files : null);
}
async function quickFlow() {
  const files = await pickFiles('image/*'); if (!files.length) return;
  const p = newProject(); p.name = 'Foto con música ' + new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }); start(p);
  busy('Importando…'); const recs = (await importFiles(files)).filter((r) => r.kind === 'image'); busy(null); if (S.project !== p) return;
  if (!recs.length) return goHome();
  const ratio = await dialog({ title: '¿Dónde lo vas a publicar?', buttons: [{ label: 'Publicación · 4:5', value: '4:5', acc: true }, { label: 'Reels o historia · 9:16', value: '9:16', acc: true }], cancel: true, stack: true });
  if (S.project !== p) return; p.ratio = ratio || '9:16';
  p.main = recs.map((r) => ({ ...mkClip(r), out: 5 })); // tal cual, sin efectos
  changed(); fitZoom(); seek(0); openMusic({ startAt: 0, quick: true });
}
// en ordenador: arrastra archivos a la ventana para importarlos
function initDrop() {
  const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); document.body.classList.add('drop'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  addEventListener('drop', (e) => {
    document.body.classList.remove('drop'); if (!has(e)) return; e.preventDefault(); const files = [...e.dataTransfer.files];
    if (!files.length || $('#exp').classList.contains('on') || $('#modal').style.display === 'flex') return;
    if (S.project) { closeSheet(); addMain(files); } else newFlow(files);
  });
}
// el teclado del móvil no tapa el panel en el que se escribe
function initKeyboard() {
  const vv = window.visualViewport; if (!vv) return;
  const fix = () => { const k = Math.round(innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty('--kb', (vv.scale < 1.05 && k > 90 ? k : 0) + 'px'); };
  vv.addEventListener('resize', fix); vv.addEventListener('scroll', fix);
}
// los consejos, en un único sitio: el botón de la cabecera
function tips() {
  const app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  openSheet('Consejos', (b) => b.append(...[
    IN_CLAUDE && ['Estás en la versión de Claude', 'Edita y exporta con normalidad. Para buscar canciones y grabar tu voz, usa la que tienes en GitHub Pages.'],
    ['Importa el original', 'Al elegir fotos o vídeos, toca «Opciones» y marca «Actual»: así el iPhone no los comprime.'],
    ['Exporta a la medida', '1080p para Instagram y TikTok; 4K para guardarlo en tu galería.'],
    ['Súbelo sin perder calidad', 'En Instagram: Ajustes › Calidad de archivos multimedia › «Subir con la calidad más alta».'],
    ['Edita con las manos', 'Mantén pulsado un clip, un texto o una canción para moverlo. En la vista previa, pellizca para ampliar o girar.'],
    !app && !IN_CLAUDE && ['Instálala', 'En Safari: Compartir › «Añadir a pantalla de inicio». Funciona sin conexión.'],
  ].filter(Boolean).map(([t, d]) => h('div', { style: { margin: '0 0 16px' } }, h('b', { style: { fontWeight: 600 } }, t), h('div', { class: 'note', style: { margin: '2px 0 0' } }, d)))), { over: true });
}

// ---------- arranque ----------
function boot() {
  window.Corte = { S };
  initPlayer(); initTimeline(); initUI(); initDrop(); initKeyboard();
  UI.onBack = goHome;
  $('#hNew').onclick = () => newFlow(); $('#hQuick').onclick = quickFlow; $('#hInfo').onclick = tips;
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.project) { if (S.project.main.length) S.project.thumb = snapshotThumb(); saveProject(S.project); } });
  addEventListener('error', (e) => console.error('Error:', e.message));
  renderHome().then(tidy); dropTemp();
  idle(() => { loadMB(); fontCss(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !IN_CLAUDE) {
    const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !S.project) location.reload(); }); // versión nueva: se aplica sola si no estás editando
  }
}
boot();
