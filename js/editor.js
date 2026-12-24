// El editor: abrir y cerrar proyectos y los dos flujos de inicio. Se carga justo después de enseñar la pantalla de inicio.
import { S, bus, $, newProject, saveProject, isEmpty, isBlank, db, toast, dialog, promptDlg, confirmDlg, changed, mkClip, busy, uid, idle, sleep, today } from './core.js';
import { loadMedia, loadMediaRecord, importFiles, warmScan, getAudioBuffer, releaseMedia, sweepMedia, savingMedia } from './media.js';
import { initPlayer, resizePreview, seek, pause, dropAllVideos, PV, requestDraw } from './player.js';
import { dropMix } from './sound.js';
import { initTimeline, fitZoom } from './timeline.js';
import { initUI, renderTools, updateHeader, UI, addMain } from './ui.js';
import { openMusic, prefetchMusic } from './music.js';
import { dropTemp } from './export.js';
import { fontCss, clearCaches } from './render.js';
import { warmGL } from './gl.js';
import { closeSheet } from './kit.js';

let home = async () => {}; // vuelve a pintar la lista de proyectos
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
  delete p.song; // hasta la versión 7, la canción entera se apuntaba para ponerla en otra app
  if (p.clean) return; p.clean = 1;
  if ('quick' in p && p.main.length && p.main.every((c, i) => c.kind !== 'image' || c.kb === (i % 2 ? 2 : 1))) for (const c of p.main) c.kb = 0;
  delete p.quick;
}
export async function openProject(id) {
  const p = (await db.get('proj', id))?.data; if (!p || S.project) return;
  cleanOld(p); p.ovl = p.ovl.filter((o) => !isBlank(o)); if (!p.kept && !isEmpty(p)) p.kept = true;
  const lost = await loadMedia([...usedMids(p)]); if (S.project) return;
  for (const r of [...S.media.values()]) if (r.meta?.artMid) loadMediaRecord(r.meta.artMid).catch(() => {});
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
    const p = S.project; if (!p) return; prefetchMusic(); fontCss(); const heard = new Set([...p.aud, ...p.main.filter((c) => !c.mute), ...p.ovl].map((x) => x.mid));
    await Promise.all([...heard].map(async (id) => { const r = S.media.get(id); if (r && r.kind !== 'image' && !r._ab && (await getAudioBuffer(r)) && S.project === p) bus.emit('media', id); }));
    idle(() => S.project === p && warmGL());
  });
}
const SIDE = 480; // miniatura cuadrada de la pantalla de inicio: el centro de lo que se está viendo
function snap() { // copia de lo que se ve; pasarla a JPG, que tarda más, puede esperar
  if (!PV.W || isEmpty(S.project)) return null; const c = document.createElement('canvas'), s = Math.min(PV.W, PV.H), n = (c.width = c.height = Math.min(SIDE, s)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(PV.canvas, (PV.W - s) / 2, (PV.H - s) / 2, s, s, 0, 0, n, n); return c;
}
const jpg = (c) => { try { return c.toDataURL('image/jpeg', 0.74); } catch { return null; } };
async function goHome() {
  pause(); closeSheet(); if (!S.project) return showView('home');
  const p = S.project, shot = snap(); dropAllVideos(); dropMix(); S.project = null; S.sel = null; S.hist = []; S.fut = []; releaseMedia(); clearCaches();
  busy(null); showView('home'); const saved = saveProject(p); await sleep(30); if (shot) { p.thumb = jpg(shot); await saveProject(p); } else await saved; await home(); tidy();
}
// con la app en reposo: fuera los archivos que ya no usa ningún proyecto
const tidy = () => idle(async () => { if (S.project) return; await savingMedia(); sweepMedia(async () => { const s = new Set(); for (const r of await db.all('proj')) for (const m of usedMids(r.data)) s.add(m); return s; }); }, 4000);
export async function projectMenu(id) {
  const it = await db.get('proj', id); if (!it) return;
  const v = await dialog({ title: it.name, buttons: [{ label: 'Renombrar', value: 'ren' }, { label: 'Duplicar', value: 'dup' }, { label: 'Eliminar', value: 'del', danger: true }], cancel: true, stack: true });
  if (v === 'ren') { const n = await promptDlg('Nombre del proyecto', it.name); if (n) { it.data.name = n; it.data.kept = true; await saveProject(it.data); } }
  else if (v === 'dup') { const d = JSON.parse(JSON.stringify(it.data)); d.id = uid(); d.kept = true; d.name = it.name + ' (copia)'; d.updated = Date.now(); d.thumb = it.thumb; await saveProject(d); }
  else if (v === 'del') {
    if (!(await confirmDlg('¿Eliminar proyecto?', 'Se borrará el proyecto y sus archivos importados de esta app. Los originales de tu galería no se tocan.', 'Eliminar', true))) return;
    try { await db.del('proj', it.id); const keep = new Set(); for (const r of await db.all('proj')) for (const m of usedMids(r.data)) keep.add(m); for (const k of usedMids(it.data)) if (!keep.has(k)) { await db.del('media', k); await db.del('blob', k); S.media.delete(k); } } catch (e) { console.warn(e); toast('No se pudo eliminar el proyecto'); }
  }
  home();
}

// ---------- flujos de inicio ----------
// `files`: los archivos, o la promesa de los que se están eligiendo
export function newFlow(files) { warmScan(); start(newProject()); addMain(files); }
export async function quickFlow(picked) {
  warmScan(); const files = await picked; if (!files.length) return;
  const p = newProject(); p.name = 'Foto con música ' + today(); start(p);
  busy('Importando…'); const recs = (await importFiles(files)).filter((r) => r.kind === 'image'); busy(null); if (S.project !== p) return;
  if (!recs.length) return goHome();
  const ratio = await dialog({ title: '¿Dónde lo vas a publicar?', buttons: [['Historia o reel', '9:16'], ['Publicación', '4:5'], ['Publicación', '3:4'], ['Cuadrada', '1:1']].map(([n, value], i) => ({ label: `${n} · ${value}`, value, acc: !i })), cancel: true, stack: true });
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

export function initEditor(renderHome) {
  home = renderHome; initPlayer(); initTimeline(); initUI(); initDrop(); UI.onBack = goHome;
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.project) { const c = snap(); if (c) S.project.thumb = jpg(c); saveProject(S.project).then(home); } }); // y la portada queda lista para la próxima vez que se abra la app
  dropTemp(); tidy();
}
