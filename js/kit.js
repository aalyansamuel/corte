// Piezas de interfaz reutilizables: hoja inferior, deslizadores, rejillas de opciones, selectores y colores.
import { $, h, touch, changed } from './core.js';

let onCloseFn = null;
export function openSheet(title, build, { full = false, onClose = null } = {}) {
  closeSheet(true);
  $('#shT').textContent = title; const b = $('#shB'); b.innerHTML = ''; b.scrollTop = 0;
  const sh = $('#sheet'); sh.classList.toggle('full', full); sh.classList.add('on');
  $('#scrim').style.display = full ? 'block' : 'none';
  onCloseFn = onClose; build(b);
}
export function closeSheet(silent) {
  const sh = $('#sheet'); if (!sh.classList.contains('on')) return;
  sh.classList.remove('on'); $('#scrim').style.display = 'none';
  const f = onCloseFn; onCloseFn = null; if (f) f(silent);
}
export const sheetOpen = () => $('#sheet').classList.contains('on');

// deslizador con valor; `set` recibe el número y se encarga de modificar el modelo
export function slider(label, get, set, { min = 0, max = 1, step = 0.01, show = (v) => Math.round(v * 100) + '%', live = true } = {}) {
  const out = h('output', {}, show(get()));
  const inp = h('input', { type: 'range', min, max, step, value: get() });
  inp.addEventListener('input', () => { touch(); set(parseFloat(inp.value)); out.textContent = show(parseFloat(inp.value)); if (live) changed(); });
  inp.addEventListener('change', () => changed());
  inp.addEventListener('dblclick', () => {});
  const row = h('div', { class: 'row' }, h('label', {}, label), inp, out);
  row.refresh = () => { inp.value = get(); out.textContent = show(get()); };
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
export function toggleRow(text, get, set) {
  const b = h('button', { class: 'btn sm', style: { marginRight: '8px', marginBottom: '8px' } }, text);
  const paint = () => { b.classList.toggle('acc', !!get()); };
  b.onclick = () => { touch(); set(!get()); paint(); changed(); }; paint(); return b;
}
