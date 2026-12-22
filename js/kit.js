// Piezas de interfaz reutilizables: hoja inferior, deslizadores, rejillas de opciones, selectores y colores.
import { $, h, touch, changed } from './core.js';

let onCloseFn = null;
export function openSheet(title, build, { full = false, onClose = null } = {}) {
  closeSheet(true);
  $('#shT').textContent = title; const b = $('#shB'); b.innerHTML = ''; b.scrollTop = 0;
  const sh = $('#sheet'); sh.classList.toggle('full', full);
  // la hoja ocupa como mucho lo que hay debajo de la vista previa: así siempre se ve lo que se está cambiando
  const below = innerHeight - $('#stage').getBoundingClientRect().bottom; sh.style.maxHeight = full || below < 100 ? '' : Math.max(300, Math.round(below)) + 'px';
  sh.classList.add('on');
  $('#scrim').style.display = full ? 'block' : 'none';
  onCloseFn = onClose; build(b);
}
export function closeSheet(silent) {
  const sh = $('#sheet'); if (!sh.classList.contains('on')) return;
  sh.classList.remove('on'); $('#scrim').style.display = 'none';
  const f = onCloseFn; onCloseFn = null; if (f) f(silent);
}
export const sheetOpen = () => $('#sheet').classList.contains('on');

// deslizador con valor; `set` recibe el número y se encarga de modificar el modelo. Cada arrastre es un solo paso al deshacer
export function slider(label, get, set, { min = 0, max = 1, step = 0.01, show = (v) => Math.round(v * 100) + '%', undo = true, sync = null } = {}) {
  const out = h('output', {}, show(get()));
  const inp = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label }); let on = false;
  const zero = min < 0 && max > 0 ? -min / (max - min) : -1; // si hay valores negativos, la barra se llena desde el cero: en 0 no hay nada aplicado
  const fill = () => { const p = (inp.value - min) / (max - min); inp.style.setProperty('--a', Math.min(zero, p)); inp.style.setProperty('--b', Math.max(zero, p)); };
  inp.addEventListener('input', () => { if (undo && !on) touch(); on = true; const v = parseFloat(inp.value); set(v); out.textContent = show(v); fill(); sync?.(v); changed(); });
  inp.addEventListener('change', () => { on = false; });
  const row = h('div', { class: 'row' }, h('label', {}, label), inp, out);
  row.refresh = () => { inp.value = get(); out.textContent = show(get()); fill(); }; fill();
  return row;
}
export function grid(items, cur, pick, { cls = 'opts', render } = {}) {
  const g = h('div', { class: cls });
  const paint = (v) => { for (const b of g.children) b.classList.toggle('on', b.dataset.v === String(v)); };
  for (const it of items) {
    const [v, label] = it;
    const b = h('button', { class: 'opt', 'data-v': String(v), onclick: () => { paint(v); pick(v); } }, render ? render(it) : null, h('span', {}, label));
    g.append(b);
  }
  paint(cur); g.paint = paint; return g;
}
export function seg(items, cur, pick) {
  const g = h('div', { class: 'seg' });
  const paint = (v) => { for (const b of g.children) b.classList.toggle('on', b.dataset.v === String(v)); };
  for (const [v, label] of items) g.append(h('button', { 'data-v': String(v), onclick: () => { paint(v); pick(v); } }, label));
  paint(cur); g.paint = paint; return g;
}
export const PALETTE = ['#ffffff', '#000000', '#ffd60a', '#ff9f0a', '#ff453a', '#ff375f', '#bf5af2', '#5e5ce6', '#0a84ff', '#64d2ff', '#30d158', '#a2845e', '#f2e8cf', '#8e8e93'];
export function colors(cur, pick, list = PALETTE) {
  const g = h('div', { class: 'colors' });
  const paint = (v) => { for (const b of g.children) if (b.dataset.v) b.classList.toggle('on', b.dataset.v.toLowerCase() === String(v).toLowerCase()); };
  for (const c of list) g.append(h('button', { 'data-v': c, style: { background: c }, 'aria-label': c, onclick: () => { paint(c); pick(c); } }));
  const custom = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : '#ffffff', style: { width: '32px', height: '32px', border: '0', padding: '0', background: 'none', borderRadius: '16px' } });
  custom.addEventListener('input', () => { paint(custom.value); pick(custom.value); });
  g.append(custom); paint(cur); return g;
}
export const label = (t) => h('div', { class: 'lbl' }, t);
export const note = (t) => h('div', { class: 'note' }, t);
export function toggleRow(text, get, set, { undo = true } = {}) { // undo: false para lo que no forma parte del montaje
  const b = h('button', { class: 'btn sm', style: { marginRight: '8px', marginBottom: '8px' } }, text);
  b.refresh = () => { b.classList.toggle('acc', !!get()); b.setAttribute('aria-pressed', String(!!get())); };
  b.onclick = () => { if (undo) touch(); set(!get()); b.refresh(); if (undo) changed(); }; b.refresh(); return b;
}
