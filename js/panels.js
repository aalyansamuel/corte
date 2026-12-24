// Paneles de edición (hojas inferiores) para clips, textos, stickers, audio y proyecto.
import { S, h, icon, touch, changed, findSel, select, layoutMain, mainEnd, ovDur, toast, fmtS, mkText, mkSticker, mkAudio, isBlank, RATIOS, IN_CLAUDE, busy, afterPaint } from './core.js';
import { openSheet, closeSheet, sheetOpen, slider, strip, seg, colors, label, note, toggle, btn, btns, pickFiles } from './kit.js';
import { FILTERS, ADJUST, TRANSITIONS, ANIMS, FONTS, effAdj, fontOf } from './render.js';
import { grade } from './gl.js';
import { importBlob, importFiles, getAudioBuffer, thumbNear, thumbAlone } from './media.js';
import { play, pause, seek } from './player.js';
import { audioMode } from './sound.js';

const cur = () => findSel()?.item;
const guard = (fn) => (...a) => { const it = cur(); if (!it) { closeSheet(); return; } return fn(it, ...a); };
// Dónde colocar algo nuevo: en el cabezal y sin pasarse del final del vídeo (antes lo alargaba con la última imagen congelada)
export function placeAt(dur) {
  const end = mainEnd(); if (!end || S.t > end + 0.05) return { start: S.t, dur };
  const start = end - S.t < Math.min(0.5, end) ? Math.max(0, end - dur) : S.t; return { start, dur: Math.min(dur, end - start) };
}

function setSpeed(it, v) { // el audio cambia de duración para que suene el mismo trozo entero
  if (findSel()?.k === 'aud') it.dur = Math.max(0.05, (it.dur * (it.speed || 1)) / v); it.speed = v;
}
export function speedPanel() {
  openSheet('Velocidad', (b) => {
    const g = strip([0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4].map((v) => [v, String(v).replace('.', ',') + 'x']), cur()?.speed, guard((it, v) => { touch(); setSpeed(it, v); changed(); sl.refresh(); }));
    const sl = slider('Velocidad', () => cur()?.speed || 1, guard(setSpeed), { min: 0.25, max: 4, step: 0.05, show: (v) => v.toFixed(2).replace('.', ',') + 'x', sync: (v) => g.paint(v), named: false });
    b.append(g, sl, note('El tono del sonido cambia con la velocidad, como en una cinta.'));
  });
}
export function volumePanel() {
  openSheet('Volumen', (b) => {
    const it0 = cur(), mute = it0 && it0.kind === 'video' && toggle('Silenciar', () => cur()?.mute, guard((it, v) => { it.mute = v; }));
    b.append(slider('Volumen', () => cur()?.vol ?? 1, guard((it, v) => { it.vol = v; if (it.mute) { it.mute = false; mute?.refresh(); } }), { min: 0, max: 2, step: 0.01 }),
      slider('Entrada suave', () => cur()?.fadeIn || 0, guard((it, v) => { it.fadeIn = v; }), { min: 0, max: 5, step: 0.1, show: fmtS }),
      slider('Salida suave', () => cur()?.fadeOut || 0, guard((it, v) => { it.fadeOut = v; }), { min: 0, max: 5, step: 0.1, show: fmtS }));
    if (mute) b.append(btns(mute));
  });
}
// entrada, salida, unión con el clip siguiente y zoom lento, en un solo sitio
export function animPanel(tab = 'in') {
  const s = findSel(), it0 = s?.item; if (!it0) return; let paint = null;
  const next = s.k === 'main' && s.i < s.list.length - 1, tabs = [['in', 'Entrada'], ['out', 'Salida'], next && ['tr', 'Transición'], it0.kind === 'image' && ['kb', 'Zoom']].filter(Boolean);
  openSheet(seg(tabs, tab, (v) => { tab = v; paint(); }), (body) => {
    paint = () => {
      body.replaceChildren();
      if (tab === 'tr') return transitionBody(body, it0.id);
      if (tab === 'kb') return body.append(strip([[0, 'Ninguno'], [1, 'Acercar'], [2, 'Alejar']], cur()?.kb || 0, guard((it, v) => { touch(); it.kb = +v; changed(); })), note('La cámara se mueve despacio sobre la foto mientras dura.'));
      const key = tab === 'in' ? 'anIn' : 'anOut';
      body.append(strip(ANIMS.filter(([v]) => v !== 'type'), cur()?.[key] || 'none', guard((it, v) => { touch(); it[key] = v; if (v !== 'none' && (it.anDur || 0) < 0.15) it.anDur = 0.5; changed(); })),
        slider('Duración', () => cur()?.anDur || 0.5, guard((it, v) => { it.anDur = v; }), { min: 0.15, max: 2, step: 0.05, show: fmtS }));
    };
    paint();
  });
}
function transitionBody(b, id) {
  const get = () => S.project.main.find((x) => x.id === id);
  b.append(strip(TRANSITIONS, get()?.tr.type, (v) => { const x = get(); if (!x) return; touch(); x.tr = { ...x.tr, type: v }; changed(); }),
    slider('Duración', () => get()?.tr.dur || 0.5, (v) => { const x = get(); if (x) x.tr = { ...x.tr, dur: v }; }, { min: 0.2, max: 2, step: 0.05, show: fmtS }),
    S.project.main.length > 2 ? btns(btn('Aplicar a todas', () => { const x = get(); if (!x) return; touch(); S.project.main.forEach((m, k) => { if (k < S.project.main.length - 1) m.tr = { ...x.tr }; }); changed(); toast('Aplicada a todas las uniones'); })) : '');
}
export function transitionPanel(i) {
  const c = S.project.main[i]; if (!c) return; select({ k: 'main', id: c.id });
  openSheet('Transición', (b) => transitionBody(b, c.id));
}
// Las muestras se pintan después de abrir el panel y de una en una: el panel aparece al instante. Las de la última imagen se guardan
let samples = { of: null, done: new Map() };
function swatch(it) {
  const q = thumbNear(S.media.get(it.mid), it.in || 0), of = it.mid + ':' + (q?.t ?? ''), todo = []; if (samples.of !== of) samples = { of, done: new Map() }; const { done } = samples;
  const paint = ([v]) => { let c = done.get(v); if (!c) todo.push([(c = h('canvas', { class: 'sw', width: 128, height: 128 })), v]); return c; };
  const put = (c, src, w, hh) => { const s = Math.max(128 / w, 128 / hh), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.clearRect(0, 0, 128, 128); x.drawImage(src, 64 - (w * s) / 2, 64 - (hh * s) / 2, w * s, hh * s); };
  paint.run = () => todo.length && afterPaint(() => { const im = thumbAlone(q); if (!im) return; const w = im.width, hh = im.height; for (const [c] of todo) put(c, im, w, hh);
    const step = () => { const j = todo.shift(); if (!j || !j[0].isConnected) return; const [c, v] = j; if (v !== 'none') { const g = grade(im, w, hh, effAdj({ filter: v, fint: 1, adj: {} }), 160, false, of); if (g) put(c, g, g.width, g.height); } done.set(v, c); setTimeout(step); }; setTimeout(step, 30); });
  return paint;
}
export function filterPanel(tab = 'filter') {
  let paint = null, adj = 'bri';
  openSheet(seg([['filter', 'Filtros'], ['adj', 'Ajustes']], tab, (v) => { tab = v; paint(); }), (body) => {
    paint = () => {
      body.replaceChildren();
      if (tab === 'filter') {
        const sw = swatch(cur() || {}), ints = slider('Intensidad', () => cur()?.fint ?? 1, guard((it, v) => { it.fint = v; }), { min: 0, max: 1, step: 0.01 }), only = () => ints.classList.toggle('off', (cur()?.filter || 'none') === 'none');
        body.append(strip(FILTERS.map((f) => [f.id, f.n]), cur()?.filter, guard((it, v) => { touch(); it.filter = v; it.fint = 1; ints.refresh(); only(); changed(); }), { render: sw, pic: true }), ints); only(); sw.run();
      } else { // un solo deslizador: el del ajuste elegido
        const val = (k) => (cur()?.adj || {})[k] || 0, num = (v) => { const n = Math.round(v * 100); return n > 0 ? '+' + n : String(n).replace('-', '−'); }, box = h('div'), tags = {};
        const one = () => { const pos = ['fade', 'vig', 'shp'].includes(adj); box.replaceChildren(slider(ADJUST.find((a) => a[0] === adj)[1], () => val(adj), guard((it, v) => { it.adj = { ...(it.adj || {}), [adj]: v }; tags[adj].textContent = num(v); }), { min: pos ? 0 : -1, max: 1, step: 0.01, show: num, named: false, read: false })); };
        body.append(strip(ADJUST, adj, (v) => { adj = v; one(); }, { render: ([k]) => (tags[k] = h('b', { style: { fontSize: '15px', fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }, num(val(k)))) }), box); one();
      }
      const many = S.project.main.length > 1 && findSel()?.k === 'main';
      body.append(btns(tab === 'adj' ? btn('Restablecer', guard((it) => { touch(); it.adj = {}; changed(); paint(); })) : '', many ? btn('Aplicar a todos los clips', guard((it) => { touch(); for (const c of S.project.main) { if (tab === 'filter') { c.filter = it.filter; c.fint = it.fint; } else c.adj = { ...it.adj }; } changed(); toast('Aplicado a todos los clips'); })) : ''));
    };
    paint();
  });
}
function zorder(d) {
  const s = findSel(); if (!s || s.k !== 'ovl') return; const j = d > 0 ? s.list.length - 1 : 0; if (j === s.i) return;
  touch(); const [x] = s.list.splice(s.i, 1); s.list.splice(j, 0, x); changed();
}
export function transformPanel() {
  openSheet(findSel()?.k === 'main' || cur()?.type === 'media' ? 'Encuadre' : 'Posición', (b) => {
    const main = findSel()?.k === 'main', layers = S.project.ovl.length > 1 && !main;
    const zs = slider('Tamaño', () => cur()?.scale || 1, guard((it, v) => { it.scale = v; }), { min: 0.2, max: 4, step: 0.01 });
    const rs = slider('Giro', () => cur()?.rot || 0, guard((it, v) => { it.rot = v; }), { min: -180, max: 180, step: 1, show: (v) => Math.round(v) + '°' });
    if (main || cur()?.type === 'media') b.append(seg([['contain', 'Encajar'], ['cover', 'Rellenar']], cur()?.fit, guard((it, v) => { touch(); it.fit = v; changed(); })));
    b.append(zs, rs); if (!main) b.append(slider('Opacidad', () => cur()?.op ?? 1, guard((it, v) => { it.op = v; }), { min: 0, max: 1, step: 0.01 }));
    b.append(btns(btn('90°', guard((it) => { touch(); it.rot = (((it.rot || 0) + 90 + 180) % 360) - 180; changed(); rs.refresh(); }), 'sm', icon('rot')),
      btn('Voltear', guard((it) => { touch(); it.flip = !it.flip; changed(); }), 'sm', icon('flip')),
      layers ? btn('Delante', () => zorder(1), 'sm', icon('up')) : '', layers ? btn('Detrás', () => zorder(-1), 'sm', icon('dn')) : '',
      btn('Restablecer', guard((it) => { touch(); Object.assign(it, { x: 0, y: 0, scale: it.type === 'media' ? 0.55 : 1, rot: 0, flip: false, op: 1 }); changed(); transformPanel(); }))));
  });
}
export function durationPanel() {
  openSheet('Duración', (b) => {
    const g = strip([2, 3, 5, 8, 10, 15, 30].map((v) => [v, v + ' s']), cur()?.out, guard((it, v) => { touch(); it.out = v; changed(); sl.refresh(); }));
    const sl = slider('Duración', () => cur()?.out || 3, guard((it, v) => { it.out = v; }), { min: 0.5, max: 30, step: 0.1, show: fmtS, sync: (v) => g.paint(v), named: false });
    b.append(g, sl, btns(S.project.aud.length ? btn('Igualar a la música', guard((it) => { const end = Math.max(0, ...S.project.aud.map((a) => a.start + a.dur)); touch(); it.out = Math.max(0.5, it.out + (end - mainEnd())); changed(); sl.refresh(); g.paint(it.out); })) : '',
      S.project.main.filter((c) => c.kind === 'image').length > 1 ? btn('Aplicar a todas las fotos', guard((it) => { touch(); for (const c of S.project.main) if (c.kind === 'image') c.out = it.out; changed(); toast('Duración aplicada a todas las fotos'); })) : ''));
  });
}
// formato del vídeo y lo que se ve detrás cuando la imagen no lo llena (o se le ha quitado el fondo)
export function canvasPanel(tab = 'ratio') {
  // los cinco primeros son los de Instagram: historias y reels, y publicaciones verticales, cuadradas y horizontales
  const L = [['9:16', 'Historia o reel'], ['4:5', 'Publicación'], ['3:4', 'Publicación'], ['1:1', 'Cuadrada'], ['1.91:1', 'Horizontal'], ['16:9', 'YouTube'], ['4:3', 'Clásico'], ['21:9', 'Cine']].map(([v, n]) => [v, [n, h('small', {}, v.replace('.', ','))]]);
  let paint = null;
  openSheet(seg([['ratio', 'Formato'], ['bg', 'Fondo']], tab, (v) => { tab = v; paint(); }), (body) => {
    const setBg = (o) => { S.project.bg = { ...S.project.bg, ...o }; changed(); };
    const photo = async () => {
      const id = S.project.id, [f] = await pickFiles('image/*', false); if (!f || S.project?.id !== id) return; busy('Importando…');
      try { const [r] = await importFiles([f]); if (r?.kind === 'image' && S.project?.id === id) { touch(); setBg({ mode: 'image', mid: r.id }); paintBg(); } } finally { busy(null); }
    };
    const under = h('div'), paintBg = () => {
      const bg = S.project.bg, r = bg.mid && S.media.get(bg.mid); under.replaceChildren();
      if (bg.mode === 'color') under.append(colors(bg.color, (c) => { touch('fondo'); setBg({ color: c }); }));
      else if (bg.mode === 'blur') under.append(note('Detrás se ve la propia imagen, ampliada y desenfocada.'));
      else under.append(btns(btn(r ? 'Cambiar foto' : 'Elegir foto', photo, r ? 'sm' : 'sm main', icon('photo'))), r ? '' : note('Elige la foto que se verá detrás.'));
      m.paint(bg.mode);
    };
    const m = seg([['color', 'Color'], ['blur', 'Desenfoque'], ['image', 'Foto']], S.project.bg.mode, (v) => { touch(); setBg({ mode: v }); paintBg(); if (v === 'image' && !S.project.bg.mid) photo(); });
    paint = () => {
      body.replaceChildren(); if (tab === 'bg') { body.append(m, under); return paintBg(); }
      body.append(strip(L, S.project.ratio, (v) => { touch(); S.project.ratio = v; S.project.set = 1; changed(); }, // set: lo has elegido tú; ya no lo cambia el primer archivo
        { render: ([v]) => { const [a, c] = RATIOS[v], s = 30 / Math.max(a, c); return h('div', { style: { height: '32px', display: 'flex', alignItems: 'center' } }, h('div', { style: { width: a * s + 'px', height: c * s + 'px', border: '2px solid currentColor', borderRadius: '5px' } })); } }));
    };
    paint();
  });
}

// ---------- texto ----------
const TSTYLES = [
  ['clean', 'Limpio', { color: '#ffffff', stroke: 0, bgMode: 'none', shadow: false, glow: false }],
  ['shadow', 'Sombra', { color: '#ffffff', stroke: 0, bgMode: 'none', shadow: true, glow: false }],
  ['outline', 'Contorno', { color: '#ffffff', stroke: 1, strokeColor: '#000000', bgMode: 'none', shadow: false, glow: false }],
  ['caption', 'Subtítulo', { color: '#ffd60a', stroke: 1.1, strokeColor: '#000000', bgMode: 'none', shadow: false, glow: false }],
  ['box', 'Caja', { color: '#000000', stroke: 0, bgMode: 'line', bgColor: '#ffffff', shadow: false, glow: false }],
  ['tag', 'Etiqueta', { color: '#ffffff', stroke: 0, bgMode: 'line', bgColor: '#ff375f', shadow: false, glow: false }],
  ['block', 'Bloque', { color: '#ffffff', stroke: 0, bgMode: 'block', bgColor: '#000000', shadow: false, glow: false }],
  ['neon', 'Neón', { color: '#64d2ff', stroke: 0, bgMode: 'none', shadow: false, glow: true }],
  ['pop', 'Pop', { color: '#ff375f', stroke: 1, strokeColor: '#ffffff', bgMode: 'none', shadow: true, glow: false }],
];
export function addText() {
  touch(); const o = Object.assign(mkText(S.t), placeAt(3)); S.project.ovl.push(o); changed(); select({ k: 'ovl', id: o.id }); textPanel(true);
}
let editing = null; // texto abierto en el panel
// al cerrar el panel, un texto que se ha quedado sin escribir no se deja en el vídeo
function dropBlank(id) {
  const L = S.project?.ovl; if (!L || !L.some(isBlank) || (editing === id && sheetOpen())) return;
  const sel = S.sel && L.find((x) => x.id === S.sel.id); S.project.ovl = L.filter((x) => !isBlank(x)); if (sel && isBlank(sel)) select(null); changed();
}
export function textPanel(isNew = false) {
  let tab = 'text'; const id = cur()?.id;
  setTimeout(() => (editing = id));
  let paint = null;
  openSheet(seg([['text', 'Texto'], ['font', 'Fuente'], ['style', 'Estilo'], ['anim', 'Animación']], tab, (v) => { tab = v; paint(); }), (body) => {
    paint = () => {
      body.replaceChildren(); const o = cur(); if (!o) return closeSheet();
      if (tab === 'text') {
        const ta = h('textarea', { class: 'ta', placeholder: 'Escribe tu texto', maxlength: 400 }); ta.value = o.ph ? '' : o.text;
        ta.addEventListener('input', guard((it) => { if (!it.ph) touch('texto'); it.text = ta.value; delete it.ph; changed(); }));
        body.append(ta, seg([['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], o.align, guard((it, v) => { touch(); it.align = v; changed(); })),
          slider('Tamaño', () => cur()?.size || 0.07, guard((it, v) => { it.size = v; }), { min: 0.02, max: 0.25, step: 0.002, show: (v) => String(Math.round(v * 1000) / 10).replace('.', ',') }));
        if (isNew) setTimeout(() => ta.focus(), 250);
        isNew = false;
      } else if (tab === 'font') {
        body.append(strip(FONTS.map((f) => [f.id, f.n]), o.font, guard((it, v) => { touch(); it.font = v; const f = fontOf(v); if (!f.w.includes(it.weight)) it.weight = f.w[f.w.length - 1]; changed(); }),
          { render: ([v]) => h('div', { style: { font: `${fontOf(v).w.slice(-1)[0]} 20px ${fontOf(v).css}`, lineHeight: '1' } }, 'Aa') }),
          btns(toggle('Mayúsculas', () => cur()?.upper, guard((it, v) => { it.upper = v; })), toggle('Cursiva', () => cur()?.italic, guard((it, v) => { it.italic = v; }))),
          slider('Espaciado', () => cur()?.spacing || 0, guard((it, v) => { it.spacing = v; }), { min: -0.05, max: 0.4, step: 0.005, show: (v) => Math.round(v * 100) }));
      } else if (tab === 'style') {
        body.append(strip(TSTYLES.map(([v, n]) => [v, n]), null, guard((it, v) => { touch(); Object.assign(it, TSTYLES.find((s) => s[0] === v)[2]); changed(); paint(); }),
          { render: ([v]) => { const s = TSTYLES.find((x) => x[0] === v)[2]; return h('div', { style: { font: '800 18px -apple-system,sans-serif', color: s.color, background: s.bgMode !== 'none' ? s.bgColor : 'transparent', padding: '2px 6px', borderRadius: '5px', WebkitTextStroke: s.stroke ? `1px ${s.strokeColor}` : '', textShadow: s.glow ? `0 0 8px ${s.color}` : '' } }, 'Aa'); } }),
          label('Color del texto'), colors(o.color, guard((it, c) => { touch('color'); it.color = c; changed(); })),
          slider('Contorno', () => cur()?.stroke || 0, guard((it, v) => { it.stroke = v; }), { min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 50) }),
          label('Color del contorno'), colors(o.strokeColor, guard((it, c) => { touch('contorno'); it.strokeColor = c; if (!it.stroke) it.stroke = 0.8; changed(); })),
          label('Fondo'), seg([['none', 'Sin fondo'], ['line', 'Por línea'], ['block', 'Bloque']], o.bgMode, guard((it, v) => { touch(); it.bgMode = v; changed(); })),
          colors(o.bgColor, guard((it, c) => { touch('caja'); it.bgColor = c; if (it.bgMode === 'none') it.bgMode = 'line'; changed(); })),
          btns(toggle('Sombra', () => cur()?.shadow, guard((it, v) => { it.shadow = v; })), toggle('Brillo neón', () => cur()?.glow, guard((it, v) => { it.glow = v; }))),
          slider('Opacidad', () => cur()?.op ?? 1, guard((it, v) => { it.op = v; }), { min: 0.1, max: 1, step: 0.01 }));
      } else {
        const sideBody = h('div'); let side = 'in';
        const p2 = () => { sideBody.replaceChildren(); const key = side === 'in' ? 'anIn' : 'anOut'; sideBody.append(strip(ANIMS.filter(([v]) => side === 'in' || v !== 'type'), cur()?.[key] || 'none', guard((it, v) => { touch(); it[key] = v; changed(); }))); };
        body.append(seg([['in', 'Entrada'], ['out', 'Salida']], side, (v) => { side = v; p2(); }), sideBody,
          slider('Duración', () => cur()?.anDur || 0.4, guard((it, v) => { it.anDur = v; }), { min: 0.15, max: 3, step: 0.05, show: fmtS }));
        p2();
      }
    };
    paint();
  }, { onClose: (swap) => { editing = null; if (swap) setTimeout(() => dropBlank(id), 20); else dropBlank(id); } });
}

// ---------- stickers ----------
const EMOJIS = '❤️ 😍 😂 🔥 ✨ 🎉 🥳 😎 🙌 👏 💯 ⭐️ 🌟 💫 🌈 ☀️ 🌙 ⚡️ 💥 💖 💕 🫶 👀 🤩 😭 🥹 😅 🤯 💀 👑 🎶 🎧 📸 🎬 🍿 🌴 🌊 🏖️ ⛰️ 🌸 🌹 🍕 ☕️ 🥂 🎂 🎁 ✈️ 🚀 🏆 ⚽️ 🏀 💪 🐶 🐱 ✅ ❌ 📍 💬 👉 👈 ⬆️ ⬇️ 🆕'.split(' ');
export function stickerPanel() {
  openSheet('Stickers', (b) => {
    const g = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(52px,1fr))', gap: '6px' } });
    for (const e of EMOJIS) g.append(h('button', { style: { fontSize: '32px', height: '54px' }, 'aria-label': 'Añadir ' + e, onclick: () => { touch(); const o = Object.assign(mkSticker(S.t, e), placeAt(3)); S.project.ovl.push(o); changed(); select({ k: 'ovl', id: o.id }); closeSheet(); } }, e));
    b.append(g);
  });
}

// ---------- audio ----------
export function voicePanel() {
  if (IN_CLAUDE) return toast('La voz en off funciona en la versión instalada de Corte (el micrófono no está disponible dentro de Claude)', 4500);
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Este navegador no permite grabar con el micrófono');
  const pid = S.project.id, startAt = S.t < mainEnd() - 0.2 ? S.t : 0; let rec = null, chunks = [], stream = null, timer = 0, asking = false, closed = false;
  const free = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; audioMode('playback'); }; // el iPhone vuelve a sonar por el altavoz normal
  openSheet('Voz en off', (b) => {
    const time = h('div', { style: { fontSize: '30px', fontWeight: '700', textAlign: 'center', margin: '8px 0', fontVariantNumeric: 'tabular-nums' } }, '0:00');
    const btn = h('button', { 'aria-label': 'Grabar', style: { width: '76px', height: '76px', borderRadius: '38px', background: '#ff453a', margin: '6px auto', display: 'block', boxShadow: '0 0 0 5px var(--s1),0 0 0 7px #fff' } });
    const msg = h('div', { class: 'note', style: { textAlign: 'center' } }, 'Toca para grabar y vuelve a tocar para parar. El vídeo se reproduce sin sonido mientras hablas.');
    btn.onclick = async () => {
      if (rec) { if (rec.state === 'recording') rec.stop(); return; } if (asking) return; asking = true;
      pause(); audioMode('play-and-record'); // en iPhone hay que pedirlo antes de abrir el micrófono
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { asking = false; free(); return toast(e.name === 'NotAllowedError' ? 'Sin permiso para usar el micrófono: actívalo en los ajustes del navegador para esta página' : e.name === 'NotFoundError' ? 'No se ha encontrado ningún micrófono' : 'No se pudo abrir el micrófono', 4500); }
      asking = false; if (closed) return free();
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 192000 } : undefined); chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstart = () => { const t0 = Date.now(); if (S.project?.main.length) { seek(startAt); play(true); } timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); time.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 250); };
      rec.onstop = async () => {
        clearInterval(timer); pause(); free();
        try {
          const m = await importBlob(new Blob(chunks, { type: (rec.mimeType || 'audio/mp4').split(';')[0] }), { name: 'Voz en off', kind: 'audio', src: 'voice' }); if (S.project?.id !== pid) return;
          touch(); const a = mkAudio(m, startAt); S.project.aud.push(a); changed(); select({ k: 'aud', id: a.id }); closeSheet(); seek(startAt); toast('Voz añadida');
        } catch (e) { console.error(e); toast('No se pudo guardar la grabación'); }
      };
      rec.start(); btn.style.borderRadius = '14px'; btn.setAttribute('aria-label', 'Parar');
    };
    b.append(time, btn, msg);
  }, { onClose: () => { closed = true; if (rec && rec.state === 'recording') rec.stop(); } });
}
export async function extractAudio(clip) {
  const rec = S.media.get(clip.mid), pid = S.project.id, ab = await getAudioBuffer(rec); if (S.project?.id !== pid) return;
  if (!ab) return toast('Este vídeo no tiene audio');
  const c = S.project.main.find((x) => x.id === clip.id), e = c && layoutMain().find((x) => x.c === c); if (!e) return;
  touch();
  const a = { ...mkAudio(rec, e.start), in: c.in, dur: (c.out - c.in) / c.speed, speed: c.speed, vol: c.vol, fadeIn: c.fadeIn || 0, fadeOut: c.fadeOut || 0, name: 'Audio · ' + rec.name };
  S.project.aud.push(a); c.mute = true; changed(); select({ k: 'aud', id: a.id }); toast('Audio separado en su propia pista');
}
export function fitAudioToVideo() { // recorta o alarga el audio para que acabe con el vídeo
  const a = cur(); if (!a) return; const end = Math.max(mainEnd(), ...S.project.ovl.map((o) => o.start + ovDur(o)));
  if (end <= a.start + 0.05) return toast('El audio empieza después del final del vídeo');
  const rec = S.media.get(a.mid), max = rec ? (rec.dur - a.in) / (a.speed || 1) : a.dur, want = end - a.start;
  touch(); a.dur = Math.min(max, want); changed(); toast(max < want - 0.1 ? `Al audio no le queda más sonido: termina ${fmtS(want - max)} antes que el vídeo` : 'El audio termina ahora con el vídeo', 3200);
}
