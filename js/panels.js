// Paneles de edición (hojas inferiores) para clips, textos, stickers, audio y proyecto.
import { S, h, icon, touch, changed, findSel, select, layoutMain, mainEnd, projDur, ovDur, clamp, toast, fmtS, uid, mkText, mkSticker, mkAudio, RATIOS, $, IN_CLAUDE } from './core.js';
import { openSheet, closeSheet, slider, grid, seg, colors, label, note, toggleRow } from './kit.js';
import { FILTERS, ADJUST, TRANSITIONS, ANIMS, FONTS, effAdj, fontOf } from './render.js';
import { grade } from './gl.js';
import { importBlob, getAudioBuffer } from './media.js';
import { requestDraw, resizePreview } from './player.js';

const cur = () => findSel()?.item;
const guard = (fn) => (...a) => { const it = cur(); if (!it) { closeSheet(); return; } return fn(it, ...a); };
const pct = (v) => Math.round(v * 100) + '%';

export function speedPanel() {
  openSheet('Velocidad', (b) => {
    const sl = slider('Velocidad', () => cur()?.speed || 1, guard((it, v) => { it.speed = v; }), { min: 0.25, max: 4, step: 0.05, show: (v) => v.toFixed(2).replace('.', ',') + 'x' });
    b.append(grid([0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4].map((v) => [v, v + 'x']), cur()?.speed, guard((it, v) => { touch(); it.speed = v; changed(); sl.refresh(); })), sl,
      note('Al cambiar la velocidad el sonido cambia de tono, como en una cinta. Para cámara lenta suave, graba a 60 fps o más.'));
  });
}
export function volumePanel() {
  openSheet('Volumen y fundidos', (b) => {
    const it0 = cur(), isClip = it0 && it0.kind === 'video';
    b.append(slider('Volumen', () => cur()?.vol ?? 1, guard((it, v) => { it.vol = v; }), { min: 0, max: 2, step: 0.01 }));
    b.append(slider('Entrada', () => cur()?.fadeIn || 0, guard((it, v) => { it.fadeIn = v; }), { min: 0, max: 5, step: 0.1, show: fmtS }));
    b.append(slider('Salida', () => cur()?.fadeOut || 0, guard((it, v) => { it.fadeOut = v; }), { min: 0, max: 5, step: 0.1, show: fmtS }));
    if (isClip) b.append(toggleRow('Silenciar clip', () => cur()?.mute, guard((it, v) => { it.mute = v; })));
  });
}
export function animPanel() {
  openSheet('Animación', (b) => {
    const isText = cur()?.type === 'text', list = ANIMS.filter(([v]) => isText || v !== 'type');
    let side = 'in'; const body = h('div');
    const paint = () => {
      body.innerHTML = ''; const key = side === 'in' ? 'anIn' : 'anOut';
      body.append(grid(list.map(([v, n]) => [v, n]), cur()?.[key] || 'none', guard((it, v) => { touch(); it[key] = v; if (v !== 'none' && (it.anDur || 0) < 0.15) it.anDur = 0.5; changed(); })));
    };
    b.append(seg([['in', 'Entrada'], ['out', 'Salida']], side, (v) => { side = v; paint(); }), body,
      slider('Duración', () => cur()?.anDur || 0.5, guard((it, v) => { it.anDur = v; }), { min: 0.15, max: 2, step: 0.05, show: fmtS }));
    paint();
  });
}
function filterSwatches(it) {
  const rec = S.media.get(it.mid), im = rec?.thumbImgs?.[0]?.img; const map = {};
  if (!im || !im.naturalWidth) return map;
  for (const f of FILTERS) { const c = grade(im, im.naturalWidth, im.naturalHeight, effAdj({ filter: f.id, fint: 1, adj: {} }), 160); if (c) try { map[f.id] = c.toDataURL('image/jpeg', 0.8); } catch {} }
  return map;
}
export function filterPanel() {
  openSheet('Filtros', (b) => {
    const sw = filterSwatches(cur() || {});
    const ints = slider('Intensidad', () => cur()?.fint ?? 1, guard((it, v) => { it.fint = v; }), { min: 0, max: 1, step: 0.01 });
    b.append(grid(FILTERS.map((f) => [f.id, f.n]), cur()?.filter, guard((it, v) => { touch(); it.filter = v; it.fint = 1; ints.refresh(); changed(); }),
      { render: ([v]) => h('div', { class: 'sw', style: { backgroundImage: sw[v] ? `url(${sw[v]})` : '' } }) }), ints,
      h('button', { class: 'btn sm', onclick: guard((it) => { touch(); for (const c of S.project.main) { c.filter = it.filter; c.fint = it.fint; } changed(); toast('Filtro aplicado a todos los clips'); }) }, 'Aplicar a todo el vídeo'));
  });
}
export function adjustPanel() {
  openSheet('Ajustes', (b) => {
    const rows = ADJUST.map(([k, n]) => {
      const pos = ['fade', 'vig', 'shp'].includes(k);
      return slider(n, () => (cur()?.adj || {})[k] || 0, guard((it, v) => { it.adj = { ...(it.adj || {}), [k]: v }; }), { min: pos ? 0 : -1, max: 1, step: 0.01, show: (v) => Math.round(v * 100) });
    });
    b.append(...rows, h('button', { class: 'btn sm', onclick: guard((it) => { touch(); it.adj = {}; changed(); rows.forEach((r) => r.refresh()); }) }, 'Restablecer'));
  });
}
export function transitionPanel(i) {
  const c = S.project.main[i]; if (!c) return;
  select({ k: 'main', id: c.id });
  openSheet('Transición', (b) => {
    const get = () => S.project.main.find((x) => x.id === c.id);
    b.append(grid(TRANSITIONS, get()?.tr.type, (v) => { const x = get(); if (!x) return; touch(); x.tr = { ...x.tr, type: v }; changed(); }),
      slider('Duración', () => get()?.tr.dur || 0.5, (v) => { const x = get(); if (x) x.tr = { ...x.tr, dur: v }; }, { min: 0.2, max: 2, step: 0.05, show: fmtS }),
      h('button', { class: 'btn sm', onclick: () => { const x = get(); if (!x) return; touch(); S.project.main.forEach((m, k) => { if (k < S.project.main.length - 1) m.tr = { ...x.tr }; }); changed(); toast('Aplicada a todas las uniones'); } }, 'Aplicar a todas'));
  });
}
export function transformPanel() {
  openSheet('Ajustar encuadre', (b) => {
    const isMain = findSel()?.k === 'main';
    const zs = slider('Zoom', () => cur()?.scale || 1, guard((it, v) => { it.scale = v; }), { min: 0.2, max: 4, step: 0.01 });
    const rs = slider('Rotación', () => cur()?.rot || 0, guard((it, v) => { it.rot = v; }), { min: -180, max: 180, step: 1, show: (v) => Math.round(v) + '°' });
    if (isMain || cur()?.type === 'media') b.append(seg([['contain', 'Encajar'], ['cover', 'Rellenar']], cur()?.fit, guard((it, v) => { touch(); it.fit = v; changed(); })));
    b.append(zs, rs,
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
        h('button', { class: 'btn sm', onclick: guard((it) => { touch(); it.rot = (((it.rot || 0) + 90 + 180) % 360) - 180; changed(); rs.refresh(); }) }, icon('rot'), '90°'),
        h('button', { class: 'btn sm', onclick: guard((it) => { touch(); it.flip = !it.flip; changed(); }) }, icon('flip'), 'Voltear'),
        h('button', { class: 'btn sm', onclick: guard((it) => { touch(); Object.assign(it, { x: 0, y: 0, scale: it.type === 'media' ? 0.55 : 1, rot: 0, flip: false }); changed(); zs.refresh(); rs.refresh(); }) }, 'Restablecer')),
      note('También puedes arrastrar con un dedo y pellizcar o girar con dos sobre la vista previa.'));
  });
}
export function opacityPanel() { openSheet('Opacidad', (b) => b.append(slider('Opacidad', () => cur()?.op ?? 1, guard((it, v) => { it.op = v; }), { min: 0, max: 1, step: 0.01 }))); }
export function durationPanel() {
  openSheet('Duración de la foto', (b) => {
    const sl = slider('Duración', () => cur()?.out || 3, guard((it, v) => { it.out = v; }), { min: 0.5, max: 30, step: 0.1, show: fmtS });
    b.append(grid([2, 3, 5, 8, 10, 15, 30].map((v) => [v, v + ' s']), cur()?.out, guard((it, v) => { touch(); it.out = v; changed(); sl.refresh(); })), sl,
      h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
        h('button', { class: 'btn sm', onclick: guard((it) => { const end = Math.max(0, ...S.project.aud.map((a) => a.start + a.dur)); if (!end) return toast('Primero añade música'); touch(); it.out = Math.max(0.5, it.out + (end - mainEnd())); changed(); sl.refresh(); }) }, 'Igualar a la música'),
        h('button', { class: 'btn sm', onclick: guard((it) => { touch(); for (const c of S.project.main) if (c.kind === 'image') c.out = it.out; changed(); toast('Duración aplicada a todas las fotos'); }) }, 'Aplicar a todas las fotos')));
  });
}
export function kbPanel() {
  openSheet('Zoom lento', (b) => b.append(seg([[0, 'Ninguno'], [1, 'Acercar'], [2, 'Alejar']], cur()?.kb || 0, guard((it, v) => { touch(); it.kb = +v; changed(); })),
    note('Movimiento suave de cámara sobre la foto (efecto Ken Burns), ideal para fotos con música.')));
}
export function ratioPanel() {
  const L = [['9:16', 'Reels · TikTok'], ['4:5', 'Instagram'], ['1:1', 'Cuadrado'], ['3:4', '3:4'], ['16:9', 'YouTube'], ['4:3', '4:3'], ['21:9', 'Cine']];
  openSheet('Formato', (b) => b.append(grid(L, S.project.ratio, (v) => { touch(); S.project.ratio = v; changed(); resizePreview(); },
    { render: ([v]) => { const [a, c] = RATIOS[v], s = 30 / Math.max(a, c); return h('div', { style: { width: a * s + 'px', height: c * s + 'px', border: '2px solid currentColor', borderRadius: '4px' } }); } })));
}
export function bgPanel() {
  openSheet('Lienzo', (b) => {
    b.append(seg([['blur', 'Desenfoque'], ['color', 'Color']], S.project.bg.mode, (v) => { touch(); S.project.bg.mode = v; changed(); }),
      label('Color de fondo'), colors(S.project.bg.color, (c) => { touch(); S.project.bg = { mode: 'color', color: c }; changed(); }),
      note('El lienzo rellena el espacio libre cuando el vídeo o la foto no ocupan todo el formato.'));
  });
}

// ---------- texto ----------
const TSTYLES = [
  ['clean', 'Limpio', { color: '#ffffff', stroke: 0, bgMode: 'none', shadow: true, glow: false }],
  ['outline', 'Contorno', { color: '#ffffff', stroke: 1, strokeColor: '#000000', bgMode: 'none', shadow: false, glow: false }],
  ['caption', 'Subtítulo', { color: '#ffd60a', stroke: 1.1, strokeColor: '#000000', bgMode: 'none', shadow: false, glow: false }],
  ['box', 'Caja', { color: '#000000', stroke: 0, bgMode: 'line', bgColor: '#ffffff', shadow: false, glow: false }],
  ['tag', 'Etiqueta', { color: '#ffffff', stroke: 0, bgMode: 'line', bgColor: '#ff375f', shadow: false, glow: false }],
  ['block', 'Bloque', { color: '#ffffff', stroke: 0, bgMode: 'block', bgColor: '#000000', shadow: false, glow: false }],
  ['neon', 'Neón', { color: '#64d2ff', stroke: 0, bgMode: 'none', shadow: false, glow: true }],
  ['pop', 'Pop', { color: '#ff375f', stroke: 1, strokeColor: '#ffffff', bgMode: 'none', shadow: true, glow: false }],
];
export function addText() {
  touch(); const o = mkText(S.t); S.project.ovl.push(o); changed(); select({ k: 'ovl', id: o.id }); textPanel(true);
}
export function textPanel(isNew = false) {
  let tab = 'text';
  openSheet('Texto', (b) => {
    const tabs = seg([['text', 'Texto'], ['font', 'Fuente'], ['style', 'Estilo'], ['anim', 'Animación']], tab, (v) => { tab = v; paint(); });
    const body = h('div'); b.append(tabs, body);
    const paint = () => {
      body.innerHTML = ''; const o = cur(); if (!o) return closeSheet();
      if (tab === 'text') {
        const ta = h('textarea', { class: 'ta', placeholder: 'Escribe tu texto', maxlength: 400 }); ta.value = isNew ? '' : o.text;
        ta.addEventListener('input', guard((it) => { touch(); it.text = ta.value || ' '; changed(); }));
        body.append(ta, seg([['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']], o.align, guard((it, v) => { touch(); it.align = v; changed(); })),
          slider('Tamaño', () => cur()?.size || 0.07, guard((it, v) => { it.size = v; }), { min: 0.02, max: 0.25, step: 0.002, show: (v) => Math.round(v * 1000) / 10 }));
        if (isNew) setTimeout(() => ta.focus(), 250);
        isNew = false;
      } else if (tab === 'font') {
        body.append(grid(FONTS.map((f) => [f.id, f.n]), o.font, guard((it, v) => { touch(); it.font = v; const f = fontOf(v); if (!f.w.includes(it.weight)) it.weight = f.w[f.w.length - 1]; changed(); }),
          { render: ([v]) => h('div', { style: { font: `${fontOf(v).w.slice(-1)[0]} 20px ${fontOf(v).css}`, lineHeight: '1' } }, 'Aa') }),
          h('div', {}, toggleRow('MAYÚSCULAS', () => cur()?.upper, guard((it, v) => { it.upper = v; })), toggleRow('Cursiva', () => cur()?.italic, guard((it, v) => { it.italic = v; }))),
          slider('Espaciado', () => cur()?.spacing || 0, guard((it, v) => { it.spacing = v; }), { min: -0.05, max: 0.4, step: 0.005, show: (v) => Math.round(v * 100) }));
      } else if (tab === 'style') {
        body.append(grid(TSTYLES.map(([v, n]) => [v, n]), null, guard((it, v) => { touch(); Object.assign(it, TSTYLES.find((s) => s[0] === v)[2]); changed(); paint(); }),
          { render: ([v]) => { const s = TSTYLES.find((x) => x[0] === v)[2]; return h('div', { style: { font: '800 18px -apple-system,sans-serif', color: s.color, background: s.bgMode !== 'none' ? s.bgColor : 'transparent', padding: '2px 6px', borderRadius: '5px', WebkitTextStroke: s.stroke ? `1px ${s.strokeColor}` : '', textShadow: s.glow ? `0 0 8px ${s.color}` : '' } }, 'Aa'); } }),
          label('Color del texto'), colors(o.color, guard((it, c) => { touch(); it.color = c; changed(); })),
          slider('Contorno', () => cur()?.stroke || 0, guard((it, v) => { it.stroke = v; }), { min: 0, max: 2, step: 0.05, show: (v) => Math.round(v * 50) }),
          label('Color del contorno'), colors(o.strokeColor, guard((it, c) => { touch(); it.strokeColor = c; if (!it.stroke) it.stroke = 0.8; changed(); })),
          label('Fondo'), seg([['none', 'Sin fondo'], ['line', 'Por línea'], ['block', 'Bloque']], o.bgMode, guard((it, v) => { touch(); it.bgMode = v; changed(); })),
          colors(o.bgColor, guard((it, c) => { touch(); it.bgColor = c; if (it.bgMode === 'none') it.bgMode = 'line'; changed(); })),
          h('div', {}, toggleRow('Sombra', () => cur()?.shadow, guard((it, v) => { it.shadow = v; })), toggleRow('Brillo neón', () => cur()?.glow, guard((it, v) => { it.glow = v; }))),
          slider('Opacidad', () => cur()?.op ?? 1, guard((it, v) => { it.op = v; }), { min: 0.1, max: 1, step: 0.01 }));
      } else {
        const sideBody = h('div'); let side = 'in';
        const p2 = () => { sideBody.innerHTML = ''; const key = side === 'in' ? 'anIn' : 'anOut'; sideBody.append(grid(ANIMS, cur()?.[key] || 'none', guard((it, v) => { touch(); it[key] = v; changed(); }))); };
        body.append(seg([['in', 'Entrada'], ['out', 'Salida']], side, (v) => { side = v; p2(); }), sideBody,
          slider('Duración', () => cur()?.anDur || 0.4, guard((it, v) => { it.anDur = v; }), { min: 0.15, max: 3, step: 0.05, show: fmtS }));
        p2();
      }
    };
    paint();
  });
}

// ---------- stickers ----------
const EMOJIS = '❤️ 😍 😂 🔥 ✨ 🎉 🥳 😎 🙌 👏 💯 ⭐️ 🌟 💫 🌈 ☀️ 🌙 ⚡️ 💥 💖 💕 🫶 👀 🤩 😭 🥹 😅 🤯 💀 👑 🎶 🎧 📸 🎬 🍿 🌴 🌊 🏖️ ⛰️ 🌸 🌹 🍕 ☕️ 🥂 🎂 🎁 ✈️ 🚀 🏆 ⚽️ 🏀 💪 🐶 🐱 ✅ ❌ 📍 💬 👉 👈 ⬆️ ⬇️ 🆕'.split(' ');
export function stickerPanel() {
  openSheet('Stickers', (b) => {
    const g = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(52px,1fr))', gap: '6px' } });
    for (const e of EMOJIS) g.append(h('button', { style: { fontSize: '32px', height: '54px', borderRadius: '12px', background: 'var(--s2)' }, onclick: () => { touch(); const o = mkSticker(S.t, e); S.project.ovl.push(o); changed(); select({ k: 'ovl', id: o.id }); closeSheet(); } }, e));
    b.append(g, note('Después de añadirlo, arrástralo y pellízcalo en la vista previa.'));
  });
}

// ---------- audio ----------
export function voicePanel() {
  if (IN_CLAUDE) return toast('La voz en off funciona en la versión instalada de Corte (el micrófono no está disponible dentro de Claude)', 4500);
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('Este navegador no permite grabar con el micrófono');
  let rec = null, chunks = [], stream = null, t0 = 0, timer = 0, startAt = S.t;
  openSheet('Voz en off', (b) => {
    const time = h('div', { style: { fontSize: '30px', fontWeight: '800', textAlign: 'center', margin: '8px 0', fontVariantNumeric: 'tabular-nums' } }, '0:00');
    const btn = h('button', { style: { width: '76px', height: '76px', borderRadius: '38px', background: '#ff453a', margin: '6px auto', display: 'block', boxShadow: '0 0 0 5px var(--s1),0 0 0 7px #fff' } });
    const msg = note('Se añadirá en la posición actual del cabezal (' + fmtS(startAt) + '). Toca para empezar y vuelve a tocar para parar.');
    btn.onclick = async () => {
      if (!rec) {
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
        catch { return toast('Permiso de micrófono denegado'); }
        const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
        rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 192000 } : undefined); chunks = [];
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop()); clearInterval(timer);
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/mp4' });
          try { const m = await importBlob(blob, { name: 'Voz en off', kind: 'audio', src: 'voice' }); touch(); const a = mkAudio(m, startAt); S.project.aud.push(a); changed(); select({ k: 'aud', id: a.id }); closeSheet(); toast('Voz añadida'); }
          catch (e) { toast('No se pudo guardar la grabación'); }
        };
        rec.start(); t0 = Date.now(); btn.style.borderRadius = '14px';
        timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); time.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 250);
      } else { rec.stop(); }
    };
    b.append(time, btn, msg);
  }, { onClose: () => { if (rec && rec.state === 'recording') rec.stop(); } });
}
export async function extractAudio(c) {
  const rec = S.media.get(c.mid); const ab = await getAudioBuffer(rec);
  if (!ab) return toast('Este vídeo no tiene audio');
  const e = layoutMain().find((x) => x.c.id === c.id);
  touch();
  const a = { ...mkAudio(rec, e ? e.start : 0), in: c.in, dur: (c.out - c.in) / c.speed, speed: c.speed, vol: c.vol, name: 'Audio · ' + rec.name };
  S.project.aud.push(a); c.mute = true; changed(); select({ k: 'aud', id: a.id }); toast('Audio separado en su propia pista');
}
export function fitAudioToVideo() {
  const a = cur(); if (!a) return; const end = Math.max(mainEnd(), ...S.project.ovl.map((o) => o.start + ovDur(o)));
  if (end <= a.start) return toast('El audio empieza después del final del vídeo');
  touch(); a.dur = Math.min(a.dur, end - a.start); a.fadeOut = Math.max(a.fadeOut || 0, Math.min(1.5, a.dur / 4)); changed(); toast('Audio ajustado al final del vídeo con fundido');
}
