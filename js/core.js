// Estado global, modelo del proyecto, historial, almacenamiento y utilidades de interfaz.
// dentro de Claude (artefacto) la red, el micrófono y las descargas directas están limitados
export const IN_CLAUDE = typeof window.claude?.use === 'function' || /(^|\.)(claude\.(ai|com)|claudeusercontent\.com)$/i.test(location.hostname);

export const S = {
  project: null,        // proyecto abierto
  media: new Map(),     // id -> registro de medio (con blob, url, duración…)
  t: 0,                 // posición del cabezal (s)
  playing: false,
  sel: null,            // { k: 'main'|'ovl'|'aud', id }
  pps: 64,              // píxeles por segundo en la línea de tiempo
  hist: [], fut: [],
  grab: false,          // hay un gesto en curso en la línea de tiempo: nada se recoloca hasta soltar
};

// ---------- eventos ----------
const listeners = {};
export const bus = {
  on(ev, fn) { (listeners[ev] ||= []).push(fn); },
  emit(ev, data) { for (const fn of listeners[ev] || []) { try { fn(data); } catch (e) { console.error(e); } } },
};

// ---------- utilidades ----------
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, p) => a + (b - a) * p;
export const idle = (fn, ms = 1500) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: ms }) : setTimeout(fn, 60));
export const afterPaint = (fn) => requestAnimationFrame(() => setTimeout(fn)); // lo que no hace falta para la primera imagen
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const $ = (s, r = document) => r.querySelector(s);
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function fmt(t) { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0'); }
export function fmtS(t) { return (Math.round(t * 10) / 10).toFixed(1).replace('.', ',') + ' s'; }
export function fmtBytes(b) { if (b > 1e9) return (b / 1e9).toFixed(2).replace('.', ',') + ' GB'; if (b > 1e6) return (b / 1e6).toFixed(1).replace('.', ',') + ' MB'; return Math.max(1, Math.round(b / 1e3)) + ' KB'; }
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
export function icon(name) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'i'); const u = document.createElementNS(NS, 'use'); u.setAttribute('href', '#i-' + name); s.append(u); return s; }

// ---------- audio compartido ----------
let _ac = null, unlocked = false;
export function ac() { if (!_ac) _ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); return _ac; }
export function audioMode(type) { try { if (navigator.audioSession) { navigator.audioSession.type = type; return true; } } catch {} return false; }
export function unlockAudio() {
  const c = ac();
  if (c.state !== 'running') c.resume().catch(() => {});
  if (unlocked) return; unlocked = true;
  if (audioMode('playback')) return;
  try { // iPhone en modo silencio (iOS antiguos): un <audio> mudo activa la sesión de reproducción
    const n = 8000, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))); a.loop = true; a.volume = 0.01; a.setAttribute('playsinline', ''); a.play().catch(() => {});
  } catch {}
}

// ---------- modelo ----------
export const RATIOS = { '9:16': [9, 16], '4:5': [4, 5], '1:1': [1, 1], '3:4': [3, 4], '16:9': [16, 9], '4:3': [4, 3], '21:9': [21, 9] };
export function canvasSize(ratio, short) {
  const [a, b] = RATIOS[ratio] || [9, 16];
  const even = (x) => Math.max(2, Math.round(x / 2) * 2);
  return a <= b ? [even(short), even(short * b / a)] : [even(short * a / b), even(short)];
}
export function nearestRatio(w, h) {
  let best = '9:16', bd = 1e9; const r = w / h;
  for (const [k, [a, b]] of Object.entries(RATIOS)) { const d = Math.abs(Math.log(r / (a / b))); if (d < bd) { bd = d; best = k; } }
  return best;
}
export function newProject() {
  const d = new Date();
  return { id: uid(), v: 1, name: 'Proyecto ' + d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
    created: Date.now(), updated: Date.now(), ratio: '9:16', clean: 1, bg: { mode: 'color', color: '#000000' }, main: [], ovl: [], aud: [],
    exp: { res: 1080, fps: 30, q: 'max', codec: 'avc', mbps: 0 } };
}
const baseVisual = () => ({ speed: 1, vol: 1, mute: false, fadeIn: 0, fadeOut: 0, x: 0, y: 0, scale: 1, rot: 0, flip: false, fit: 'contain', filter: 'none', fint: 1, adj: {}, kb: 0, anIn: 'none', anOut: 'none', anDur: 0.5, op: 1 });
export function mkClip(m) {
  return { id: uid(), mid: m.id, kind: m.kind, in: 0, out: m.kind === 'video' ? m.dur : 3, ...baseVisual(), tr: { type: 'none', dur: 0.5 } };
}
// todo lo que se añade entra tal cual: sin animaciones, fundidos ni sombras hasta que se elijan
export function mkOverlayMedia(m, start) { return { ...mkClip(m), type: 'media', start, scale: 0.55 }; }
export function mkText(start, text = 'Escribe aquí') {
  return { id: uid(), type: 'text', start, dur: 3, x: 0, y: 0, scale: 1, rot: 0, op: 1, anIn: 'none', anOut: 'none', anDur: 0.4,
    text, font: 'Montserrat', weight: 800, italic: false, upper: false, size: 0.075, color: '#ffffff', align: 'center', spacing: 0,
    stroke: 0, strokeColor: '#000000', bgMode: 'none', bgColor: '#000000', shadow: false, ph: true };
}
export function mkSticker(start, emoji) { return { id: uid(), type: 'sticker', start, dur: 3, x: 0, y: 0, scale: 1, rot: 0, op: 1, anIn: 'none', anOut: 'none', anDur: 0.35, emoji, size: 0.22 }; }
export function mkSong(start, dur, meta) { return { id: uid(), type: 'song', start, dur, x: 0, y: 0.28, scale: 1, rot: 0, op: 1, anIn: 'none', anOut: 'none', anDur: 0.35, title: meta.title || 'Canción', artist: meta.artist || '', artMid: meta.artMid || null, style: 'card' }; }
export function mkAudio(m, start) { return { id: uid(), mid: m.id, start, in: 0, dur: m.dur, speed: 1, vol: 1, fadeIn: 0, fadeOut: 0, name: m.name, src: m.src || 'file' }; }

export const clipDur = (c) => Math.max(0.05, (c.out - c.in) / (c.kind === 'image' ? 1 : c.speed || 1));
export const ovDur = (o) => (o.type === 'media' ? clipDur(o) : o.dur);
export function trDurAt(main, i, d0, d1) {
  const c = main[i]; if (!c || !c.tr || c.tr.type === 'none' || i >= main.length - 1) return 0;
  return clamp(c.tr.dur, 0.1, Math.min(d0, d1) / 2);
}
let LM = [], LMp = null;
export function layoutMain(p = S.project) {
  const m = p.main, n = m.length;
  if (p === LMp && LM.length === n) { // ¿sigue siendo válida la anterior?
    let k = 0;
    for (; k < n; k++) { const c = m[k], e = LM[k], tr = c.tr; if (e.c !== c || e.v0 !== c.in || e.v1 !== c.out || e.v2 !== c.speed || e.v3 !== (tr && tr.type) || e.v4 !== (tr && tr.dur)) break; }
    if (k === n) return LM;
  }
  const L = []; let t = 0; const ds = m.map(clipDur);
  m.forEach((c, i) => {
    const d = ds[i], tr = i < n - 1 ? trDurAt(m, i, d, ds[i + 1]) : 0;
    L.push({ c, i, start: t, end: t + d, d, tr, v0: c.in, v1: c.out, v2: c.speed, v3: c.tr && c.tr.type, v4: c.tr && c.tr.dur });
    t += d - tr;
  });
  LM = L; LMp = p; return L;
}
export function mainEnd(p = S.project) { const L = layoutMain(p); return L.length ? L[L.length - 1].end : 0; }
export function projDur(p = S.project) {
  if (!p) return 0;
  let d = mainEnd(p);
  for (const o of p.ovl) d = Math.max(d, o.start + ovDur(o));
  if (!p.main.length && !p.ovl.length) for (const a of p.aud) d = Math.max(d, a.start + a.dur);
  return d;
}
// clips principales visibles en t (dos durante una transición)
export function activeMain(t, L = layoutMain()) {
  if (!L.length) return null;
  const T = L[L.length - 1].end; t = clamp(t, 0, T - 1e-4);
  for (let k = 0; k < L.length; k++) {
    const e = L[k];
    if (t >= e.start && t < e.end) {
      const n = L[k + 1];
      if (n && e.tr > 0 && t >= n.start) return { a: e, b: n, p: clamp((t - n.start) / e.tr, 0, 1), type: e.c.tr.type };
      return { a: e, b: null, p: 0 };
    }
  }
  return { a: L[L.length - 1], b: null, p: 0 };
}
export function findSel(sel = S.sel) {
  const p = S.project; if (!sel || !p) return null;
  const list = sel.k === 'main' ? p.main : sel.k === 'ovl' ? p.ovl : p.aud;
  const i = list.findIndex((x) => x.id === sel.id);
  return i < 0 ? null : { item: list[i], list, i, k: sel.k };
}
export function select(sel) { S.sel = sel && findSel(sel) ? sel : null; bus.emit('select'); }

// ---------- historial ----------
// Cada acción es un paso. Con `tag`, los cambios seguidos del mismo tipo (escribir, mover un deslizador) cuentan como uno solo.
let tagWas = null, tagAt = 0;
const snap = () => JSON.stringify(S.project, (k, v) => (k === 'updated' || k === 'thumb' || k === 'kept' ? undefined : v));
export function touch(tag = null) {
  if (!S.project) return; const n = performance.now(), same = tag && tag === tagWas && n - tagAt < 700; tagWas = tag; tagAt = n; if (same) return;
  S.hist.push(snap()); if (S.hist.length > 80) S.hist.shift(); S.fut.length = 0;
}
function restore(json) {
  const { thumb, kept, id } = S.project, p = JSON.parse(json); if (p.id !== id) return;
  Object.assign(p, { thumb, kept }); S.project = p; if (S.sel && !findSel(S.sel)) S.sel = null; changed(); bus.emit('select');
}
export const isBlank = (o) => o.type === 'text' && (o.ph || !o.text.trim());
const noBlanks = (j) => { if (!j || !j.includes('"type":"text"')) return j; const p = JSON.parse(j); p.ovl = p.ovl.filter((o) => !isBlank(o)); return JSON.stringify(p); }; // al deshacer no reaparecen textos sin escribir
function travel(from, to) { // los pasos que no llegaron a cambiar nada se saltan
  const now = snap(); let j; tagWas = null; do j = noBlanks(from.pop()); while (j === now);
  if (j) { to.push(now); restore(j); } else bus.emit('change');
}
export const undo = () => S.project && S.hist.length && travel(S.hist, S.fut);
export const redo = () => S.project && S.fut.length && travel(S.fut, S.hist);
const saveSoon = debounce(() => saveProject(S.project), 700);
export function changed() { if (!S.project) return; S.project.updated = Date.now(); bus.emit('change'); saveSoon(); }

// ---------- IndexedDB ----------
let dbp = null;
function idb() {
  return (dbp ||= new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('sin IndexedDB'));
    const r = indexedDB.open('corte', 2);
    r.onupgradeneeded = () => { const d = r.result; for (const n of ['proj', 'media']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'id' }); if (!d.objectStoreNames.contains('blob')) d.createObjectStore('blob'); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => (dbp = null); d.onversionchange = () => { d.close(); dbp = null; }; res(d); }; r.onerror = () => rej(r.error);
  }).catch((e) => { dbp = null; throw e; }));
}
async function op(store, mode, fn, again = true) {
  const d = await idb();
  try { return await new Promise((res, rej) => { const tx = d.transaction(store, mode); const r = fn(tx.objectStore(store)); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Operación cancelada')); }); }
  catch (e) { if (!again || !/InvalidState|Unknown/.test(e?.name || '')) throw e; dbp = null; return op(store, mode, fn, false); } // Safari pierde a veces la conexión tras un rato en segundo plano
}
export const db = {
  put: (s, v, k) => op(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k))),
  get: (s, k) => op(s, 'readonly', (o) => o.get(k)),
  all: (s) => op(s, 'readonly', (o) => o.getAll()),
  keys: (s) => op(s, 'readonly', (o) => o.getAllKeys()),
  del: (s, k) => op(s, 'readwrite', (o) => o.delete(k)),
};
let saveWarned = false;
export const isEmpty = (p) => !p.main.length && !p.ovl.length && !p.aud.length;
export async function saveProject(p) {
  if (!p || (isEmpty(p) && !p.kept)) return; p.kept = true; // un proyecto al que no se llegó a añadir nada no se guarda
  try { await db.put('proj', { id: p.id, name: p.name, updated: p.updated, dur: projDur(p), thumb: p.thumb || null, data: p }); }
  catch (e) { if (!saveWarned) { saveWarned = true; toast('No se pudo guardar el borrador en este navegador'); } console.warn(e); }
}

// ---------- interfaz: avisos y diálogos ----------
let toastT = 0;
export function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
export function busy(msg) { const b = $('#busy'); if (!b) return; b.textContent = msg || ''; b.style.display = msg ? 'block' : 'none'; }
export function dialog({ title = '', text = '', input = null, cancel = false, stack = false, buttons = [{ label: 'Aceptar', value: true, acc: true }] }) { // cancel: tocar fuera o Escape cierra sin elegir nada; stack: opciones una debajo de otra
  return new Promise((res) => {
    const m = $('#modal'); $('#mT').textContent = title; $('#mP').textContent = text; const x = $('#mX'); x.innerHTML = '';
    let inp = null;
    if (input != null) { inp = h('input', { class: 'inp', value: input, maxlength: 80 }); x.append(inp); setTimeout(() => { inp.focus(); inp.select(); }, 60); }
    const a = $('#mA'); a.replaceChildren(); a.classList.toggle('stack', stack); const no = cancel ? { value: null } : buttons.find((b) => !b.value);
    const key = (e) => { if (e.key === 'Escape' && no) done(no.value); };
    const done = (v) => { m.style.display = 'none'; m.onclick = null; removeEventListener('keydown', key); res(inp ? (v ? inp.value.trim() : null) : v); };
    addEventListener('keydown', key); m.onclick = (e) => { if (e.target === m && no) done(no.value); };
    for (const b of buttons) a.append(h('button', { class: 'btn sm' + (b.acc ? ' main' : b.danger ? ' del' : ''), onclick: () => done(b.value) }, b.label));
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); });
    m.style.display = 'flex';
  });
}
export const confirmDlg = (title, text, ok = 'Aceptar', danger = false) => dialog({ title, text, buttons: [{ label: 'Cancelar', value: false }, { label: ok, value: true, acc: !danger, danger }] });
export const promptDlg = (title, value) => dialog({ title, input: value, buttons: [{ label: 'Cancelar', value: false }, { label: 'Guardar', value: true, acc: true }] });
