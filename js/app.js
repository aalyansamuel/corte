// Arranque, pantalla de inicio, proyectos y flujo rápido «Foto + canción».
import { S, bus, $, h, icon, newProject, saveProject, db, toast, dialog, promptDlg, confirmDlg, fmt, projDur, changed, touch, mkClip, busy, uid, idle, IN_CLAUDE } from './core.js';
import { loadMediaRecord, importFiles, loadMB, getAudioBuffer, releaseMedia } from './media.js';
import { initPlayer, resizePreview, seek, pause, dropAllVideos, PV, requestDraw } from './player.js';
import { initTimeline, fitZoom } from './timeline.js';
import { initUI, renderTools, updateHeader, UI, addMain } from './ui.js';
import { openMusic, prefetchMusic } from './music.js';
import { fontCss, clearCaches } from './render.js';
import { openSheet, closeSheet } from './kit.js';

function showView(id) { for (const v of document.querySelectorAll('.view')) v.classList.toggle('on', v.id === id); }

// ---------- proyectos ----------
function usedMids(p) {
  const s = new Set();
  for (const c of p.main) s.add(c.mid);
  for (const o of p.ovl) { if (o.mid) s.add(o.mid); if (o.artMid) s.add(o.artMid); }
  for (const a of p.aud) { s.add(a.mid); }
  return s;
}
async function openProject(p) {
  S.project = p; S.hist = []; S.fut = []; S.sel = null; S.t = 0;
  showView('editor');
  const missing = [];
  await Promise.all([...usedMids(p)].map(async (id) => { const r = await loadMediaRecord(id).catch(() => null); if (!r) missing.push(id); else if (r.meta?.artMid) loadMediaRecord(r.meta.artMid).catch(() => {}); }));
  if (S.project !== p) return;
  if (missing.length) {
    const ms = new Set(missing);
    p.main = p.main.filter((c) => !ms.has(c.mid)); p.ovl = p.ovl.filter((o) => !o.mid || !ms.has(o.mid)); p.aud = p.aud.filter((a) => !ms.has(a.mid));
    toast('Algunos archivos de este proyecto ya no están disponibles');
  }
  resizePreview(); fitZoom(); updateHeader(); renderTools(); seek(0); bus.emit('change'); requestDraw(); getReady();
}
// con el proyecto ya en pantalla: sonido, fuentes, exportador y música quedan preparados
function getReady() {
  idle(async () => {
    const p = S.project; if (!p) return; prefetchMusic(); fontCss(); await loadMB();
    for (const id of new Set([...p.aud, ...p.main.filter((c) => !c.mute), ...p.ovl].map((x) => x.mid))) { if (S.project !== p) return; const r = S.media.get(id); if (r && r.kind !== 'image' && !r._ab) { await getAudioBuffer(r); bus.emit('media', id); } }
  });
}
function snapshotThumb() {
  try { const c = document.createElement('canvas'), k = 240 / Math.max(PV.W, PV.H); c.width = Math.round(PV.W * k); c.height = Math.round(PV.H * k); c.getContext('2d').drawImage(PV.canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); } catch { return null; }
}
async function goHome() {
  pause(); closeSheet(); if (!S.project) return showView('home');
  if (S.project.main.length) S.project.thumb = snapshotThumb();
  const p = S.project; dropAllVideos(); S.project = null; S.sel = null; S.hist = []; S.fut = []; releaseMedia(); clearCaches();
  showView('home'); await saveProject(p); renderHome();
}
async function renderHome() {
  const list = $('#plist'); list.innerHTML = '';
  let items = []; try { items = (await db.all('proj')).sort((a, b) => b.updated - a.updated); } catch {}
  if (!items.length) { list.append(h('div', { class: 'empty' }, 'Aún no tienes proyectos. Empieza con «Nuevo proyecto» o prueba «Foto + canción».')); return; }
  for (const it of items) {
    const card = h('div', { class: 'pcard' },
      h('button', { style: { width: '100%', textAlign: 'left' }, onclick: () => openProject(it.data) },
        h('div', { class: 'th', style: { backgroundImage: it.thumb ? `url(${it.thumb})` : '' } }, h('span', {}, fmt(it.dur || 0))),
        h('div', { class: 'nm' }, it.name), h('div', { class: 'dt' }, new Date(it.updated).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))),
      h('button', { class: 'mo', 'aria-label': 'Opciones', onclick: () => projectMenu(it) }, icon('more')));
    list.append(card);
  }
}
async function projectMenu(it) {
  const v = await dialog({ title: it.name, buttons: [{ label: 'Cancelar', value: null }, { label: 'Duplicar', value: 'dup' }, { label: 'Renombrar', value: 'ren' }, { label: 'Eliminar', value: 'del', danger: true }] });
  if (v === 'ren') { const n = await promptDlg('Nombre del proyecto', it.name); if (n) { it.data.name = n; await saveProject(it.data); } }
  else if (v === 'dup') { const d = JSON.parse(JSON.stringify(it.data)); d.id = uid(); d.name = it.name + ' (copia)'; d.updated = Date.now(); d.thumb = it.thumb; await saveProject(d); }
  else if (v === 'del') {
    if (!(await confirmDlg('¿Eliminar proyecto?', 'Se borrará el proyecto y sus archivos importados de esta app. Los originales de tu galería no se tocan.', 'Eliminar', true))) return;
    await db.del('proj', it.id);
    try { const rest = await db.all('proj'), keep = new Set(); for (const r of rest) for (const m of usedMids(r.data)) keep.add(m); for (const k of await db.keys('media')) if (!keep.has(k)) { await db.del('media', k); await db.del('blob', k); S.media.delete(k); } } catch {}
  }
  renderHome();
}

// ---------- flujos de inicio ----------
function newFlow() {
  const p = newProject(); S.project = p; S.hist = []; S.fut = []; S.sel = null; S.t = 0;
  showView('editor'); resizePreview(); updateHeader(); renderTools(); bus.emit('change');
  addMain(); saveProject(p); getReady();
}
function quickFlow() {
  const f = $('#fMedia'); f.value = ''; f.multiple = true; f.accept = 'image/*';
  f.onchange = async () => {
    f.accept = 'video/*,image/*'; const files = [...f.files]; if (!files.length) return;
    busy('Importando…'); showView('editor');
    const recs = (await importFiles(files)).filter((r) => r.kind === 'image'); busy(null);
    if (!recs.length) { showView('home'); return toast('No se pudo importar ninguna foto'); }
    const ratio = await dialog({ title: 'Formato', text: '¿Dónde lo vas a publicar?', buttons: [{ label: '4:5 · Publicación', value: '4:5' }, { label: '9:16 · Reels', value: '9:16', acc: true }, { label: '1:1', value: '1:1' }] });
    const p = newProject(); p.ratio = ratio || '9:16'; p.name = 'Foto con música ' + new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }); p.quick = true;
    p.main = recs.map((r, i) => ({ ...mkClip(r), out: 5, kb: i % 2 ? 2 : 1, tr: { type: recs.length > 1 ? 'fade' : 'none', dur: 0.6 } }));
    await openProject(p); saveProject(p);
    openMusic({ startAt: 0, quick: true });
  };
  f.click();
}
bus.on('change', () => {
  const p = S.project; if (!p || !p.quick || !p.aud.length) return;
  p.quick = false; const a = p.aud[0], n = p.main.length; if (!n) return;
  const per = Math.max(1, a.dur / n);
  for (const c of p.main) if (c.kind === 'image') c.out = per;
  for (const o of p.ovl) if (o.type === 'song') o.dur = projDur();
  changed(); fitZoom();
});

function tips() {
  openSheet('Consejos para máxima calidad', (b) => {
    const tip = (t, d) => h('div', { style: { margin: '0 0 14px' } }, h('b', {}, t), h('div', { class: 'note', style: { margin: '3px 0 0' } }, d));
    b.append(
      tip('1 · Importa los originales', 'Al elegir fotos o vídeos, si el selector muestra «Opciones», elige el formato «Actual» para que iOS no los recomprima. Al importar verás la resolución y los Mbps del archivo.'),
      tip('2 · Exporta a la medida', 'Para Instagram: 1080p · 30 fps · Máxima (botón «Ajuste ideal para Instagram»). Para guardar en tu galería: 4K. Sin marca de agua.'),
      tip('3 · Sube sin perder calidad', 'En Instagram: Ajustes y privacidad › Calidad de archivos multimedia › activa «Subir con la calidad más alta». Sube el vídeo ya exportado en vez de añadir la música dentro de Instagram.'),
      tip('4 · Música', 'La búsqueda funciona mientras escribes. «Tendencias» y «Resultados» son fragmentos de 30 s (en iPhone, de Deezer) para uso personal; Instagram puede silenciar música con derechos. «Sin copyright» trae canciones completas con licencia Creative Commons.'),
      tip('5 · Copia directa', 'Si solo añades música o ajustas el volumen de un vídeo, al exportar aparece «⚡ Copia directa»: la imagen original se guarda tal cual, sin recomprimir y en segundos. También conserva el HDR.'),
      tip('6 · Instálala', 'En Safari: Compartir › «Añadir a pantalla de inicio». Funciona sin conexión (salvo la búsqueda de música) y guarda tus proyectos en el iPhone.'));
  });
}

// ---------- arranque ----------
function boot() {
  window.Corte = { S };
  initPlayer(); initTimeline(); initUI();
  UI.onBack = goHome;
  $('#hNew').onclick = newFlow; $('#hQuick').onclick = quickFlow; $('#hInfo').onclick = tips;
  if (IN_CLAUDE) $('#hTip').append(h('div', { style: { marginBottom: '8px' } }, h('b', {}, 'Versión dentro de Claude: '), 'edita y exporta con normalidad; la búsqueda de música online y la voz en off funcionan en la versión instalada (GitHub Pages).'));
  $('#hTip').append(h('b', {}, 'Consejo: '), 'activa «Subir con la calidad más alta» en Instagram y exporta en 1080p · Máxima. ', h('button', { style: { color: 'var(--acc)', fontWeight: '600' }, onclick: tips }, 'Ver todos los consejos'));
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.project) { if (S.project.main.length) S.project.thumb = snapshotThumb(); saveProject(S.project); } });
  addEventListener('error', (e) => console.error('Error:', e.message));
  renderHome();
  idle(() => { loadMB(); fontCss(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !IN_CLAUDE) {
    const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !S.project) location.reload(); }); // versión nueva: se aplica sola si no estás editando
  }
}
boot();
