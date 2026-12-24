// Piezas de interfaz reutilizables: hoja inferior, deslizadores, tiras de opciones, selectores y colores.
import { $, h, icon, touch, changed } from './core.js';

let onCloseFn = null;
// `build` recibe el cuerpo y el pie (el pie no se desplaza: ahí va el botón principal).
// over: la hoja puede tapar la vista previa; si no, ocupa como mucho lo que hay debajo y siempre se ve lo que se está cambiando.
// Los paneles de edición se cierran con ✓; el resto (música, exportar, consejos), con ✕. back: vuelve a la hoja anterior.
// title: un texto o, si el panel tiene pestañas, las propias pestañas, que ocupan su sitio
// dock: justo debajo de la vista previa, que se queda entera a la vista. done: { label, run }, el botón de la derecha acepta y el de la izquierda cancela.
// tap: qué hace tocar la vista previa mientras está abierto
export function openSheet(title, build, { full = false, over = false, dock = false, back = null, done = null, tap = null, onClose = null } = {}) {
  closeSheet(true); $('#toast').classList.remove('on'); // un aviso anterior no tapa el panel que se acaba de abrir
  const x = $('#shX'), k = $('#shK'), quit = full || over || dock, head = [].concat(title), out = () => closeSheet(); $('#shT').replaceChildren(...head); $('.sh-h').classList.toggle('wide', head[0] instanceof Element && head[0].tagName !== 'IMG');
  x.className = done ? 'btn sm main' : 'ibtn'; x.replaceChildren(done ? done.label : icon(quit ? 'close' : 'check')); x.setAttribute('aria-label', done ? done.label : quit ? 'Cerrar' : 'Listo'); x.onclick = done ? () => done.run() : out;
  k.style.display = back || done ? '' : 'none'; k.replaceChildren(icon(back ? 'back' : 'close')); k.setAttribute('aria-label', back ? 'Volver a la lista' : 'Cancelar'); k.onclick = back ? () => back() : out;
  const b = $('#shB'), f = $('#shF'); b.replaceChildren(); f.replaceChildren(); b.scrollTop = 0;
  const sh = $('#sheet'), scrim = $('#scrim'); sh.classList.toggle('full', full); sh.style.transform = '';
  const below = Math.round(innerHeight - $('#stage').getBoundingClientRect().bottom); sh.style.maxHeight = dock ? Math.max(384, below) + 'px' : full || over || below < 100 ? '' : Math.max(300, below) + 'px'; sh.style.minHeight = dock ? below + 'px' : '';
  sh.classList.add('on'); $('#toast').style.bottom = dock ? Math.min(Math.max(384, below) + 12, innerHeight - 64) + 'px' : ''; // con la onda a la vista, los avisos salen encima del panel
  scrim.style.display = quit ? 'block' : 'none'; scrim.classList.toggle('clear', dock); scrim.onclick = tap || out; scrim.space = tap;
  onCloseFn = onClose; build(b, f);
}
export function closeSheet(silent) {
  const sh = $('#sheet'); if (!sh.classList.contains('on')) return;
  sh.classList.remove('on'); sh.style.transform = sh.style.transition = $('#toast').style.bottom = ''; $('#scrim').style.display = 'none';
  const f = onCloseFn; onCloseFn = null; if (f) f(silent);
}
export const sheetOpen = () => $('#sheet').classList.contains('on');
{ // se cierra también arrastrando la cabecera hacia abajo
  const hd = $('.sh-h'), sh = $('#sheet'); let g = null;
  hd.addEventListener('pointerdown', (e) => { if (e.target.closest('button,input') || e.button) return; g = { y: e.clientY, d: 0, t: performance.now() }; hd.setPointerCapture(e.pointerId); sh.style.transition = 'none'; });
  hd.addEventListener('pointermove', (e) => { if (g) { g.d = Math.max(0, e.clientY - g.y); sh.style.transform = `translateY(${g.d}px)`; } });
  const up = () => { if (!g) return; const q = g; g = null; sh.style.transition = ''; if (q.d > 90 || (q.d > 24 && q.d / (performance.now() - q.t) > 0.5)) closeSheet(); else sh.style.transform = ''; };
  hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
}

export function pickFiles(accept = 'video/*,image/*', multiple = true) {
  return new Promise((res) => { const f = $('#fMedia'); f.value = ''; f.accept = accept; f.multiple = multiple; f.onchange = () => res([...f.files]); f.oncancel = () => res([]); f.click(); });
}
export const btn = (text, onclick, cls = 'sm', ...ic) => h('button', { class: 'btn ' + cls, onclick }, ...ic, text);
export const btns = (...kids) => h('div', { class: 'btns' }, ...kids);

// deslizador con valor; `set` recibe el número y se encarga de modificar el modelo. Cada arrastre es un solo paso al deshacer
export function slider(label, get, set, { min = 0, max = 1, step = 0.01, show = (v) => Math.round(v * 100) + '%', undo = true, sync = null, named = true, read = true } = {}) { // named y read: si se ven el nombre y el valor
  const out = h('output', {}, show(get())), name = h('label', {}, label);
  const inp = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label }); let on = false;
  const zero = min < 0 && max > 0 ? -min / (max - min) : -1; // si hay valores negativos, la barra se llena desde el cero: en 0 no hay nada aplicado
  const fill = () => { const p = (inp.value - min) / (max - min); inp.style.setProperty('--a', Math.min(zero, p)); inp.style.setProperty('--b', Math.max(zero, p)); };
  inp.addEventListener('input', () => { if (undo && !on) touch(); on = true; const v = parseFloat(inp.value); set(v); out.textContent = show(v); fill(); sync?.(v); changed(); });
  inp.addEventListener('change', () => { on = false; });
  const row = h('div', { class: 'row' }, named && name, inp, read && out);
  row.refresh = () => { inp.value = get(); out.textContent = show(get()); fill(); }; fill();
  return row;
}
function choose(g, cls) { // marca la opción elegida y, en las tiras, la deja a la vista
  return (v, glide = true) => { for (const b of g.children) { const on = b.dataset.v === String(v); b.classList.toggle('on', on); if (b.dataset.v != null) b.setAttribute('aria-pressed', on);
    if (on && cls) requestAnimationFrame(() => { const x = b.offsetLeft - g.offsetLeft - (g.clientWidth - b.offsetWidth) / 2; if (g.scrollWidth > g.clientWidth) g.scrollTo({ left: x, behavior: glide ? 'smooth' : 'instant' }); }); } };
}
// tira de opciones que se desliza con el dedo. pic: cada opción es una imagen con su nombre debajo
export function strip(items, cur, pick, { render, pic = false } = {}) {
  const g = h('div', { class: 'strip' }), paint = choose(g, true);
  for (const it of items) { const [v, label] = it; g.append(h('button', { class: 'opt' + (pic ? ' pic' : ''), 'data-v': String(v), onclick: () => { paint(v); pick(v); } }, render ? render(it) : null, h('span', {}, label))); }
  paint(cur, false); g.paint = paint; return g;
}
export function seg(items, cur, pick) {
  const g = h('div', { class: 'seg' }), paint = choose(g);
  for (const [v, label] of items) g.append(h('button', { 'data-v': String(v), onclick: () => { paint(v); pick(v); } }, label));
  paint(cur); g.paint = paint; return g;
}
export const PALETTE = ['#ffffff', '#000000', '#ffd60a', '#ff9f0a', '#ff453a', '#ff375f', '#bf5af2', '#5e5ce6', '#0a84ff', '#64d2ff', '#30d158', '#a2845e', '#f2e8cf', '#8e8e93'];
const NAMES = ['Blanco', 'Negro', 'Amarillo', 'Naranja', 'Rojo', 'Rosa', 'Violeta', 'Añil', 'Azul', 'Celeste', 'Verde', 'Marrón', 'Crema', 'Gris'];
export function colors(cur, pick) {
  const g = h('div', { class: 'strip colors' }), paint = (v) => { for (const b of g.children) if (b.dataset.v) b.classList.toggle('on', b.dataset.v === String(v).toLowerCase()); };
  const any = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#ffffff', 'aria-label': 'Otro color' });
  any.addEventListener('input', () => { paint(any.value); pick(any.value); });
  g.append(h('label', { class: 'any' }, any), ...PALETTE.map((c, i) => h('button', { 'data-v': c, style: { background: c }, 'aria-label': NAMES[i], onclick: () => { paint(c); pick(c); } })));
  paint(cur); return g;
}
export const label = (t) => h('div', { class: 'lbl' }, t);
export const note = (t) => h('div', { class: 'note' }, t);
export function toggle(text, get, set, { undo = true } = {}) { // undo: false para lo que no forma parte del montaje
  const b = h('button', { class: 'btn sm' }, text);
  b.refresh = () => { b.classList.toggle('on', !!get()); b.setAttribute('aria-pressed', String(!!get())); };
  b.onclick = () => { if (undo) touch(); set(!get()); b.refresh(); if (undo) changed(); }; b.refresh(); return b;
}
