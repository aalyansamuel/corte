// Arranque y pantalla de inicio. Lo demás (editor.js y lo que usa) se carga en cuanto esto ya se ve.
import { S, $, h, db, toast, isEmpty, idle, afterPaint, IN_CLAUDE } from './core.js';
import { openSheet, pickFiles } from './kit.js';

// el editor y sus piezas, pedidos a la vez para que no se esperen unos a otros
let edP = null;
const PARTS = ['editor', 'media', 'scan', 'sound', 'player', 'render', 'gl', 'timeline', 'ui', 'panels', 'music', 'songs', 'free', 'catalog', 'fragment', 'export'];
function editor() {
  if (!edP) { document.head.append(...PARTS.map((m) => h('link', { rel: 'modulepreload', href: `js/${m}.js` }))); edP = import('./editor.js').then((E) => { E.initEditor(renderHome); return E; }); edP.catch((e) => { console.error(e); edP = null; }); }
  return edP;
}

// ---------- proyectos ----------
// La primera imagen la pinta index.html con lo guardado aquí (`corte-inicio`). Luego se comprueba con la base de datos y solo se
// rehacen las fichas que hayan cambiado
async function renderHome() {
  let items = []; try { items = (await db.all('proj')).sort((a, b) => b.updated - a.updated); } catch { if ($('.pcard')) return; }
  // proyectos en blanco que se guardaban al cancelar la selección de archivos
  for (const it of items.filter((it) => isEmpty(it.data) && /^Proyecto \d/.test(it.name))) { items.splice(items.indexOf(it), 1); db.del('proj', it.id).catch(() => {}); }
  const list = $('#plist'), was = [...list.children], old = new Map(was.map((c) => [c.dataset.v, c])), now = items.map((it) => { const c = window.corteFicha(it); return old.get(c.dataset.v) || c; });
  if (!items.length) now.push(h('div', { class: 'empty' }, h('div', { class: 'reel' }, h('b'), h('b'), h('i')), 'Tus proyectos aparecerán aquí'));
  else if (now.length === was.length && now.every((c, i) => c === was[i])) return;
  list.replaceChildren(...now);
  idle(() => { // hasta donde quepa: las miniaturas ocupan
    for (let n = 8; n >= 0; n -= 4) try { localStorage.setItem('corte-inicio', JSON.stringify(items.slice(0, n).map(({ id, name, dur, updated, thumb }) => ({ id, name, dur, updated, thumb })))); break; } catch {}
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
    ['Importa el original', 'Al elegir fotos o vídeos en la galería, toca «Opciones», abajo a la izquierda, y marca «Actual»: entran al momento y sin que el iPhone los comprima.'],
    ['Usa canciones enteras', IN_CLAUDE ? 'Añade las tuyas en Música: se quedan guardadas y puedes elegir cualquier parte.' : 'En Música › Enteras hay cientos por estilos, listas para usar en tus vídeos. De los éxitos solo se puede usar una muestra de 30 s; si tienes uno en un archivo, añádelo una vez en «Mi música» y lo tendrás siempre entero.'],
    ['Exporta a la medida', '1080p para Instagram y TikTok; 4K para guardarlo en tu galería.'],
    ['Súbelo sin perder calidad', 'En Instagram: Ajustes › Calidad de archivos multimedia › «Subir con la calidad más alta».'],
    ['Edita con las manos', 'Mantén pulsado un clip, un texto o una canción para moverlo. En la vista previa, pellizca para ampliar o girar.'],
    !app && !IN_CLAUDE && ['Instálala', 'En Safari: Compartir › «Añadir a pantalla de inicio». Funciona sin conexión.'],
  ].filter(Boolean).map(([t, d]) => h('div', { style: { margin: '0 0 16px' } }, h('b', { style: { fontWeight: 600 } }, t), h('div', { class: 'note', style: { margin: '2px 0 0' } }, d)))), { over: true });
}

// ---------- arranque ----------
window.Corte = { S };
initKeyboard();
const go = (fn) => editor().then(fn, () => toast('No se pudo cargar el editor. Comprueba la conexión.')).catch((e) => { console.error(e); toast('No se pudo abrir el proyecto'); });
$('#hNew').onclick = () => { const files = pickFiles(); go((E) => E.newFlow(files)); }; // la ventana de elegir archivos se abre ya, con el toque
$('#hQuick').onclick = () => { const files = pickFiles('image/*'); go((E) => E.quickFlow(files)); };
$('#hInfo').onclick = tips;
$('#plist').onclick = (e) => { const c = e.target.closest('.pcard'), b = c && e.target.closest('button'); if (b) go((E) => (b.className === 'th' ? E.openProject : E.projectMenu)(c.dataset.id)); };
addEventListener('error', (e) => console.error('Error:', e.message));
afterPaint(editor); renderHome();
if ('serviceWorker' in navigator && location.protocol === 'https:' && !IN_CLAUDE) {
  const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !S.project) location.reload(); }); // versión nueva: se aplica sola si no estás editando
}
