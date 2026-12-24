// Línea de tiempo: cabezal fijo en el centro, desplazamiento nativo, pellizco para zoom, tiradores para recortar
// y mantener pulsado para mover textos y audio o cambiar el orden de los clips.
// El dibujo vive dentro de la zona desplazable y cubre más ancho del que se ve: al moverse o reproducir
// lo desplaza el navegador, sin repintar; solo se vuelve a dibujar al acercarse al borde o si algo cambia.
import { S, bus, layoutMain, projDur, mainEnd, ovDur, clamp, lerp, touch, changed, select, fmt } from './core.js';
import { seek, pause, peek } from './player.js';
import { drawThumb, thumbNear } from './media.js';

let wrap, sc, sp, cv, ctx, vw = 0, vh = 0, dpr = 1, lastSet = NaN, raf = 0, hold = false;
let wheelT = 0, M = 0, CW = 0, ox = 0, pa = 0, pb = -1, liteUntil = 0, fullT = 0; // margen, ancho del dibujo, origen y tramo pintado (px del contenido)
const HANDLE = 17, OVL = 32, AUD = 36; // alto de cada fila de elementos y de audio, con su separación
let MAIN_Y = 32, MAIN_H = 60; // dónde va la fila de los clips y su alto; con el teléfono en horizontal, más baja
// tonos apagados y de la misma intensidad: se distinguen sin competir con tus imágenes
const COLORS = { text: '#5a67a8', sticker: '#8a6a34', song: '#94546f', media: '#3b7294', audio: '#24594d', wave: '#86cbb7' }, UI = { acc: '#fff', ink: '#111', clip: '#232327', key: '#38383e', mut: '#a3a3ad' };
let geo = null;
export const TL = { onTapAdd: null, onTapTransition: null, onTapSong: null };

export function initTimeline() {
  wrap = document.getElementById('tl'); sc = document.getElementById('tlS'); sp = document.getElementById('tlSp'); cv = document.getElementById('tlC'); ctx = cv.getContext('2d'); sp.append(cv);
  const css = getComputedStyle(document.documentElement); for (const [k, v] of [['acc', '--acc'], ['ink', '--acc-ink'], ['clip', '--s2'], ['key', '--s3'], ['mut', '--mut']]) UI[k] = css.getPropertyValue(v).trim() || UI[k];
  new ResizeObserver(resize).observe(wrap);
  sc.addEventListener('scroll', onScroll, { passive: true });
  sc.addEventListener('touchstart', onTouchStart, { passive: false });
  sc.addEventListener('touchmove', onTouchMove, { passive: false });
  sc.addEventListener('touchend', onTouchEnd, { passive: false });
  sc.addEventListener('touchcancel', () => { hold = false; pinch = null; drop(); });
  sc.addEventListener('pointerdown', onPointerDown);
  sc.addEventListener('pointermove', (e) => { // con ratón, el puntero avisa de lo que se puede arrastrar
    if (e.pointerType !== 'mouse' || G || !S.project) return; const q = local(e), k = hit(q.x, q.y); sc.style.cursor = !k ? 'default' : k.type === 'handle' ? 'ew-resize' : k.type === 'item' && k.r.k !== 'main' && S.sel?.id === k.r.id ? 'grab' : 'pointer';
  });
  sc.addEventListener('wheel', (e) => { // rueda: avanzar y retroceder; con Ctrl o pellizco del panel táctil: zoom
    hold = true; clearTimeout(wheelT); wheelT = setTimeout(() => (hold = false), 250);
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomBy(Math.exp(-e.deltaY / 200)); }
    else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); sc.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 24 : 1); }
  }, { passive: false });
  // solo se repinta si ha cambiado algo de lo que enseña: mover un filtro o un texto por la pantalla no la toca
  let seen = '', mine = null; const KEYS = ['main', 'ovl', 'aud', 'id', 'mid', 'in', 'out', 'speed', 'start', 'dur', 'kind', 'type', 'tr', 'mute', 'vol', 'fadeIn', 'fadeOut', 'name', 'text', 'emoji', 'title', 'song', 'artist'];
  bus.on('change', () => { updateSpacer(); const now = JSON.stringify(S.project, KEYS); if (now === seen && mine === S.project) return; seen = now; mine = S.project; draw(true); });
  for (const ev of ['select', 'media']) bus.on(ev, () => { updateSpacer(); draw(); });
  let thT = 0, thAt = 0; bus.on('thumb', () => { if (thT) return; const n = performance.now(); thT = setTimeout(() => { thT = 0; thAt = performance.now(); draw(); }, Math.max(0, thAt + 140 - n)); }); // con muchas fotos a la vez, las miniaturas se pintan por tandas
  bus.on('time', syncScroll); bus.on('fit', () => fitZoom());
}
function resize() {
  dpr = Math.min(3, window.devicePixelRatio || 1); vw = wrap.clientWidth; vh = wrap.clientHeight; M = Math.round(vw * 0.7); CW = vw + 2 * M; [MAIN_Y, MAIN_H] = vh < 145 ? [25, 38] : [32, 60];
  cv.width = Math.round(CW * dpr); cv.height = Math.round(vh * dpr); cv.style.width = CW + 'px'; cv.style.height = vh + 'px'; updateSpacer(); sl = sc.scrollLeft; syncScroll(); draw();
}
let spW = 0;
export function updateSpacer() { if (!sp || !S.project) return; const w = Math.ceil(projDur() * S.pps + vw); if (w !== spW && !(S.grab && w < spW)) { spW = w; sp.style.width = w + 'px'; } } // mientras se recorta no se encoge: el borde sigue al dedo
let sl = 0; // desplazamiento actual, sin obligar al navegador a recalcular la página
export function syncScroll() {
  if (!sc || !S.project) return; const want = Math.round(S.t * S.pps);
  if (Math.abs(sl - want) >= 1) { sc.scrollLeft = want; sl = lastSet = want; edge(); }
}
function edge() { // ¿queda poco dibujo por alguno de los lados?
  const m = Math.min(40, M / 4); if ((sl < pa + m && pa > 0) || (sl + vw > pb - m && pb < spW)) draw();
}
function onScroll() {
  const x = sc.scrollLeft; if (Math.abs(x - lastSet) < 1.5 || (S.playing && !hold)) return; // lo hemos movido nosotros
  sl = x; lastSet = NaN; edge();
  if (S.playing) pause();
  seek(x / S.pps, true);
}
export function zoomBy(f) { S.pps = clamp(S.pps * f, 6, 600); updateSpacer(); syncScroll(); draw(true); }
export function fitZoom() { const T = projDur(); if (T > 0 && vw) S.pps = clamp((vw * 0.8) / T, 6, 220); updateSpacer(); syncScroll(); draw(); }

let gx = 0;                                // al recortar un clip por la izquierda, todo se corre para que el borde siga al dedo
const V = (t) => t * S.pps - sl + vw / 2 + gx;  // posición en pantalla (para los toques)
const X = (t) => t * S.pps - ox + vw / 2 + gx;  // posición en el dibujo
let ca = 0, cb = 0;                        // tramo del dibujo que se está pintando
function rowsFor(list, st, du) {
  const ends = [], pos = new Map();
  for (const it of [...list].sort((a, b) => st(a) - st(b))) {
    let r = ends.findIndex((e) => e <= st(it) + 1e-6); if (r < 0) { r = ends.length; ends.push(0); }
    ends[r] = st(it) + du(it); pos.set(it.id, r);
  }
  return { n: ends.length, pos };
}
function layout() {
  const p = S.project;
  const o = rowsFor(p.ovl, (x) => x.start, ovDur), a = rowsFor(p.aud, (x) => x.start, (x) => x.dur);
  const gap = MAIN_H < 60 ? 5 : 10, top = MAIN_Y + MAIN_H + gap, avail = vh - top - gap * 0.6, want = o.n * OVL + (a.n + (p.song ? 1 : 0)) * AUD;
  const k = want > avail ? Math.max(0.55, avail / want) : 1;
  geo = { o, a, oh: OVL * k, ah: AUD * k, oy: top, ay: top + o.n * OVL * k };
}
function rects() {
  const p = S.project, out = [], L = layoutMain();
  L.forEach((e, i) => { const nx = L[i + 1]; out.push({ k: 'main', id: e.c.id, item: e.c, t0: e.start, t1: nx ? nx.start : e.end, y: MAIN_Y, h: MAIN_H, e }); });
  for (const it of p.ovl) out.push({ k: 'ovl', id: it.id, item: it, t0: it.start, t1: it.start + ovDur(it), y: geo.oy + geo.o.pos.get(it.id) * geo.oh, h: geo.oh - 4 });
  for (const it of p.aud) out.push({ k: 'aud', id: it.id, item: it, t0: it.start, t1: it.start + it.dur, y: geo.ay + geo.a.pos.get(it.id) * geo.ah, h: geo.ah - 4 });
  if (p.song && L.length + p.ovl.length) out.push({ k: 'song', id: 'song', item: p.song, t0: 0, t1: projDur(), y: geo.ay + geo.a.n * geo.ah, h: geo.ah - 4 });
  return out;
}

// ---------- dibujo ----------
// `lite`: mientras se arrastra o se hace zoom solo se pinta lo visible; el resto, al terminar
export function draw(lite = false) {
  if (lite) { liteUntil = performance.now() + 140; clearTimeout(fullT); fullT = setTimeout(() => draw(), 160); }
  if (!raf) raf = requestAnimationFrame(paint);
}
function rr(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function paint() {
  raf = 0; if (!S.project || !vw) return;
  layout();
  const lite = performance.now() < liteUntil;
  const o0 = Math.max(0, Math.min(Math.round(sl) - M, spW - CW)); if (o0 !== ox) { ox = o0; cv.style.transform = `translateX(${ox}px)`; }
  ca = lite ? Math.max(0, sl - ox - 30) : 0; cb = lite ? Math.min(CW, sl - ox + vw + 30) : CW; pa = ox + ca; pb = ox + cb;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, CW, vh);
  if (G && G.mode === 'order') return paintOrder();
  // regla
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120], step = steps.find((s) => s * S.pps >= 70) || 300, T = projDur();
  ctx.fillStyle = UI.mut; ctx.font = '12px -apple-system,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const at = (x) => (x + ox - gx - vw / 2) / S.pps, t0 = Math.max(0, Math.floor(at(ca) / step) * step), t1 = Math.min(at(cb), T + step);
  for (let t = t0; t <= t1; t += step) {
    const x = X(t); ctx.fillText(step < 1 && t % 1 ? '' : fmt(t), x, 10);
    ctx.fillRect(x - 0.5, 18, 1, 5); const hx = X(t + step / 2); ctx.fillRect(hx - 0.5, 20, 1, 3);
  }
  const R = rects(), sel = S.sel;
  for (const r of R) {
    const x0 = X(r.t0), x1 = X(r.t1); if (x1 < ca - 20 || x0 > cb + 20) continue;
    const w = Math.max(2, x1 - x0 - (r.k === 'main' ? 2 : 1));
    if (r.k === 'main') drawMain(r, x0, w);
    else if (r.k === 'ovl') drawBar(r, x0, w, COLORS[r.item.type] || '#666', ovlLabel(r.item));
    else if (r.k === 'song') drawSong(r, x0, w);
    else drawAudio(r, x0, w);
  }
  // botón de transición entre clips y botón «+»
  const L = layoutMain();
  L.forEach((e, i) => {
    if (!joint(L, i) || (sel && (sel.id === e.c.id || sel.id === L[i + 1].c.id))) return; const x = X(L[i + 1].start) - 1, y = MAIN_Y + MAIN_H / 2;
    if (x < ca - 20 || x > cb + 20) return;
    const set = e.c.tr.type !== 'none'; ctx.fillStyle = set ? UI.acc : '#fff'; rr(x - 13, y - 13, 26, 26, 8); ctx.fill();
    ctx.fillStyle = set ? UI.ink : '#111'; ctx.beginPath(); for (const d of [-7, 7]) { ctx.moveTo(x + d, y - 6); ctx.lineTo(x, y); ctx.lineTo(x + d, y + 6); ctx.closePath(); } ctx.fill();
  });
  const ax = X(mainEnd()) + 14 + ADD / 2, ay = MAIN_Y + MAIN_H / 2;
  ctx.fillStyle = UI.key; rr(ax - ADD / 2, ay - Math.min(ADD, MAIN_H) / 2, ADD, Math.min(ADD, MAIN_H), 14); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ax, ay - 9); ctx.lineTo(ax, ay + 9); ctx.moveTo(ax - 9, ay); ctx.lineTo(ax + 9, ay); ctx.stroke();
  // selección
  const s = sel && R.find((r) => r.id === sel.id);
  if (s) {
    const x0 = X(s.t0), x1 = X(s.t1);
    ctx.strokeStyle = UI.acc; ctx.lineWidth = 2; ctx.strokeRect(x0, s.y, x1 - x0, s.h);
    for (const side of [0, 1]) { // los tiradores: por aquí se corta
      const hx = side ? x1 - 1 : x0 - HANDLE + 1; ctx.fillStyle = UI.acc; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(hx, s.y - 1, HANDLE, s.h + 2, side ? [0, 7, 7, 0] : [7, 0, 0, 7]); else ctx.rect(hx, s.y - 1, HANDLE, s.h + 2); ctx.fill();
      const gh = Math.min(20, s.h * 0.45); ctx.fillStyle = UI.ink; rr(hx + HANDLE / 2 - 1.25, s.y + (s.h - gh) / 2, 2.5, gh, 1.25); ctx.fill();
    }
    if (s.k === 'main') { ctx.fillStyle = 'rgba(0,0,0,.65)'; const lab = (Math.round((s.t1 - s.t0) * 10) / 10).toFixed(1).replace('.', ',') + ' s';
      ctx.font = '600 12px -apple-system,sans-serif'; const lw = ctx.measureText(lab).width + 12; rr(x0 + 4, s.y + 4, lw, 18, 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(lab, x0 + 10, s.y + 13.5); }
  }
}
const ADD = 46; // botón «+» del final
const joint = (L, i) => i < L.length - 1 && Math.min(L[i].d, L[i + 1].d) * S.pps > 56; // ¿cabe el botón de transición?
const MUTE = new Path2D('M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6');
function drawMain(r, x0, w) {
  const c = r.item, rec = S.media.get(c.mid), y = r.y, hh = r.h;
  ctx.save(); rr(x0, y, w, hh, 6); ctx.clip(); ctx.fillStyle = UI.clip; ctx.fillRect(x0, y, w, hh);
  const th = rec && rec.thumbImgs;
  if (th && th.length) {
    const ar = clamp((rec.w || 9) / (rec.h || 16), 0.56, 1.78), tw = hh * ar;
    const xs = Math.max(x0, ca - tw), xe = Math.min(x0 + w, cb + tw); let j = 0;
    for (let x = x0 + Math.floor((xs - x0) / tw) * tw; x < xe; x += tw) {
      const src = c.kind === 'image' ? 0 : c.in + ((x + tw / 2 - x0) / S.pps) * c.speed;
      while (j < th.length - 1 && Math.abs(th[j + 1].t - src) <= Math.abs(th[j].t - src)) j++; // van en orden
      drawThumb(ctx, th[j], x, y, tw + 0.5, hh);
    }
  }
  const mute = c.mute && c.kind === 'video', txt = c.speed !== 1 && c.kind === 'video' ? String(c.speed).replace('.', ',') + 'x' : '';
  if (txt || mute) {
    ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const tw2 = (txt ? ctx.measureText(txt).width : 0) + (mute ? 17 : 0) + 10, tx = x0 + w - tw2 - 4;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; rr(tx, y + hh - 22, tw2, 18, 5); ctx.fill(); ctx.fillStyle = '#fff'; if (txt) ctx.fillText(txt, tx + 5, y + hh - 12.5);
    if (mute) { ctx.translate(tx + tw2 - 20.5, y + hh - 21); ctx.scale(0.66, 0.66); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(MUTE); }
  }
  ctx.restore();
}
function ovlLabel(o) { return o.type === 'text' ? 'T  ' + o.text.replace(/\n/g, ' ') : o.type === 'sticker' ? o.emoji : o.type === 'song' ? '♪  ' + o.title : (S.media.get(o.mid)?.name || 'Superposición'); }
// el nombre se repite a lo largo de las barras largas para que siempre se vea alguno
function tag(txt, x0, w, y, col = '#fff', back = null) { const tw = ctx.measureText(txt).width, st = Math.max(vw * 0.8, tw + 60); for (let x = x0 + 7; x < x0 + w && x < cb; x += st) if (x > ca - st) { if (back) { ctx.fillStyle = back; ctx.fillRect(x - 4, y - 2.5, tw + 8, 17); } ctx.fillStyle = col; ctx.fillText(txt, x, y); } }
function drawBar(r, x0, w, col, label) {
  ctx.save(); rr(x0, r.y, w, r.h, 6); ctx.fillStyle = col; ctx.fill(); ctx.clip();
  if (r.item.type === 'media') { const rec = S.media.get(r.item.mid), q = thumbNear(rec, r.item.in); if (q) { ctx.globalAlpha = 0.85; drawThumb(ctx, q, x0, r.y, r.h * clamp((rec.w || 1) / (rec.h || 1), 0.56, 1.78), r.h); ctx.globalAlpha = 1; } }
  ctx.fillStyle = '#fff'; ctx.font = '600 13px -apple-system,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  tag(label, x0, w, r.y + r.h / 2 + 0.5); ctx.restore();
}
function drawSong(r, x0, w) { // la canción entera: no está en el vídeo, se pone en Edits. Por eso va solo con el borde
  ctx.save(); rr(x0 + 1, r.y + 1, w - 2, r.h - 2, 6); ctx.fillStyle = 'rgba(148,84,111,.24)'; ctx.fill(); ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#c27d99'; ctx.stroke(); ctx.setLineDash([]); ctx.clip();
  ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; tag(`♪  ${r.item.title} · entera, en Edits`, x0, w, r.y + r.h / 2 + 0.5, '#f1d3de'); ctx.restore();
}
function drawAudio(r, x0, w) {
  const a = r.item, rec = S.media.get(a.mid);
  ctx.save(); rr(x0, r.y, w, r.h, 6); ctx.fillStyle = COLORS.audio; ctx.fill(); ctx.clip();
  const pk = rec && rec.peaks;
  if (pk) {
    ctx.fillStyle = COLORS.wave; const xs = x0 + Math.max(0, Math.ceil((ca - x0) / 3)) * 3, xe = Math.min(x0 + w, cb), mid = r.y + r.h / 2; ctx.beginPath();
    for (let x = xs; x < xe; x += 3) {
      const st = a.in + ((x - x0) / S.pps) * (a.speed || 1), i = Math.floor(st * 50), v = pk[i] || 0;
      let g = a.vol; if (a.fadeIn && (x - x0) / S.pps < a.fadeIn) g *= ((x - x0) / S.pps) / a.fadeIn; const rem = (x0 + w - x) / S.pps; if (a.fadeOut && rem < a.fadeOut) g *= rem / a.fadeOut;
      const hh = Math.max(1, v * Math.min(1, g) * (r.h - 8)); ctx.rect(x, mid - hh / 2, 2, hh);
    }
    ctx.fill();
  }
  ctx.font = '600 12px -apple-system,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  tag(a.name || 'Audio', x0, w, r.y + 4, '#fff', 'rgba(20,52,45,.86)'); ctx.restore();
}

// ---------- cambiar el orden ----------
// Al mantener pulsado un clip, todos se encogen a la misma medida y se recoloca arrastrando
const CELL = 66;
function startOrder(r, x) {
  const L = S.project.main, i = L.findIndex((c) => c.id === r.id), base = x - (i + 0.5) * CELL, L0 = layoutMain();
  G = { mode: 'order', id: r.id, i, to: i, x, base, lo: Math.min(base, vw - L.length * CELL - 30), hi: Math.max(base, 30), pos: new Map(L0.map((e) => [e.c.id, V((e.start + e.end) / 2) - CELL / 2])) };
  sc.style.overflowX = 'hidden'; if (S.playing) pause(); navigator.vibrate?.(12); draw();
}
function paintOrder() {
  const g = G, L = S.project.main, off = sl - ox; let i = 0;
  const v = g.x < 44 ? 5 : g.x > vw - 44 ? -5 : 0; if (v) g.base = clamp(g.base + v, g.lo, g.hi); // junto a los bordes, la fila avanza sola
  g.to = clamp(Math.round((g.x - g.base) / CELL - 0.5), 0, L.length - 1);
  const cell = (c, x, s) => {
    const q = thumbNear(S.media.get(c.mid), c.kind === 'image' ? 0 : (c.in + c.out) / 2), bx = x + off + (CELL - s) / 2, y = MAIN_Y + (MAIN_H - s) / 2;
    ctx.save(); rr(bx, y, s, s, 10); ctx.fillStyle = UI.clip; ctx.fill(); ctx.clip();
    drawThumb(ctx, q, bx, y, s, s); ctx.restore(); return [bx, y, s];
  };
  for (const c of L) if (c.id !== g.id) { const x = g.base + (i >= g.to ? i + 1 : i) * CELL, q = lerp(g.pos.get(c.id) ?? x, x, 0.28); g.pos.set(c.id, q); cell(c, q, 56); i++; }
  const me = L.find((c) => c.id === g.id); if (me) { const [x, y, s] = cell(me, g.x - CELL / 2, 66); ctx.strokeStyle = UI.acc; ctx.lineWidth = 2; rr(x, y, s, s, 10); ctx.stroke(); }
  if (!raf) raf = requestAnimationFrame(paint);
}
function endOrder() {
  const g = G, L = S.project.main; if (g.to === g.i) return; touch(); const [c] = L.splice(g.i, 1); L.splice(g.to, 0, c); G = null; changed();
  const e = layoutMain().find((q) => q.c.id === c.id); select({ k: 'main', id: c.id }); if (e) seek(e.start + 0.01);
}

// ---------- gestos ----------
function hit(x, y) {
  const R = rects(), sel = S.sel && R.find((r) => r.id === S.sel.id);
  if (sel && y >= sel.y - 6 && y <= sel.y + sel.h + 6) {
    const x0 = V(sel.t0), x1 = V(sel.t1);
    const inn = Math.min(8, (x1 - x0) / 4); // en trozos muy cortos, el centro sigue sirviendo para moverlos
    if (x >= x0 - HANDLE - 9 && x <= x0 + inn) return { type: 'handle', r: sel, side: 'L' };
    if (x >= x1 - inn && x <= x1 + HANDLE + 9) return { type: 'handle', r: sel, side: 'R' };
  }
  const L = layoutMain();
  for (let i = 0; i < L.length - 1; i++) { const tx = V(L[i + 1].start); if (joint(L, i) && Math.abs(x - tx) < 19 && Math.abs(y - (MAIN_Y + MAIN_H / 2)) < 21) return { type: 'tr', i }; }
  const ax = V(mainEnd()) + 14; if (x >= ax - 4 && x <= ax + ADD + 6 && y >= MAIN_Y - 4 && y <= MAIN_Y + MAIN_H + 4) return { type: 'add' };
  for (const r of R) if (y >= r.y - 1 && y <= r.y + r.h + 2 && x >= V(r.t0) && x <= V(r.t1)) return { type: 'item', r };
  return null;
}
let G = null; // gesto activo
function local(ev) { const b = wrap.getBoundingClientRect(); return { x: ev.clientX - b.left, y: ev.clientY - b.top }; }
const copy = (o) => JSON.parse(JSON.stringify(o));
// Tocar elige, arrastrar desplaza la línea de tiempo y los tiradores recortan. Mantener pulsado y arrastrar mueve un texto o un
// audio (también directamente, si ya está elegido y cabe en pantalla) o cambia un clip de sitio.
function begin(x, y, mouse) {
  const hh = hit(x, y);
  if (hh && hh.type === 'handle') { G = { mode: 'trim', side: hh.side, r: hh.r, x0: x, orig: copy(hh.r.item) }; return true; }
  const r = hh && hh.type === 'item' && !/main|song/.test(hh.r.k) ? hh.r : null;
  if (r && S.sel && r.id === S.sel.id && (mouse || (r.t1 - r.t0) * S.pps < vw * 0.6)) { G = { mode: 'move', r, x0: x, orig: copy(r.item) }; return true; }
  const g = (G = { mode: 'tap', x0: x, y0: y, moved: false }), clip = hh && hh.type === 'item' && hh.r.k === 'main' && S.project.main.length > 1 ? hh.r : null;
  if (clip) g.wait = setTimeout(() => { if (G === g && !g.moved) startOrder(clip, g.x0); }, 330);
  if (r) g.wait = setTimeout(() => { if (G !== g || g.moved) return; if (!S.sel || S.sel.id !== r.id) select({ k: r.k, id: r.id }); G = { mode: 'move', r, x0: x, orig: copy(r.item) }; sc.style.overflowX = 'hidden'; navigator.vibrate?.(12); draw(); }, 330);
  return false;
}
function start() { if (G.on) return; G.on = true; S.grab = true; if (S.playing) pause(); touch(); } // hasta que no se mueve de verdad, no hay cambio que deshacer
function drop() { // fin de un gesto: todo vuelve a su sitio
  const g = G; sc.style.overflowX = ''; if (!g) return draw(); G = null; clearTimeout(g.wait); sc.style.overflowX = '';
  if (g.on) { S.grab = false; const d = gx / S.pps; gx = 0; peek(null); updateSpacer(); seek(S.t - d); }
  draw();
}
function snapT(t, ignoreId, main = false) { // imán con el cabezal y con los bordes de los demás elementos
  const cands = [S.t, 0]; for (const r of rects()) if (r.id !== ignoreId && r.k !== 'song' && !(main && r.k === 'main')) cands.push(r.t0, r.t1);
  let best = t, bd = 9 / S.pps; for (const c of cands) if (Math.abs(c - t) < bd) { bd = Math.abs(c - t); best = c; }
  return best;
}
function moveTo(x) {
  if (G && G.mode === 'order') { G.x = x; return; }
  if (!G || (G.mode !== 'trim' && G.mode !== 'move')) return;
  if (!G.on && Math.abs(x - G.x0) < 3) return; start();
  let dt = (x - G.x0) / S.pps; const it = G.r.item, o = G.orig, rec = S.media.get(it.mid), k = G.r.k, len = G.r.t1 - G.r.t0;
  if (G.mode === 'move') { it.start = Math.max(0, snapT(o.start + dt, it.id)); const e = snapT(it.start + len, it.id); if (e !== it.start + len) it.start = Math.max(0, e - len); }
  else if (k === 'main' || (k === 'ovl' && it.type === 'media')) {
    const still = it.kind === 'image', sp = still ? 1 : it.speed, maxOut = still ? 3600 : rec ? rec.dur : o.out;
    if (k === 'ovl') { const e0 = G.side === 'R' ? o.start + len : o.start; dt = snapT(e0 + dt, it.id) - e0; if (G.side === 'L') dt = Math.max(dt, -o.start); }
    else if (G.side === 'R') { const e0 = G.r.e.end; dt = snapT(e0 + dt, it.id, true) - e0; }
    if (G.side === 'R') it.out = clamp(o.out + dt * sp, o.in + 0.1 * sp, maxOut);
    else {
      if (still) it.out = clamp(o.out - dt, 0.1, 3600); else it.in = clamp(o.in + dt * sp, 0, o.out - 0.1 * sp);
      const d = still ? o.out - it.out : (it.in - o.in) / sp; if (k === 'ovl') it.start = Math.max(0, o.start + d); else gx = d * S.pps;
    }
  } else if (k === 'ovl') {
    if (G.side === 'R') it.dur = Math.max(0.2, snapT(o.start + o.dur + dt, it.id) - o.start);
    else { const ns = clamp(snapT(o.start + dt, it.id), 0, o.start + o.dur - 0.2); it.dur = o.dur - (ns - o.start); it.start = ns; }
  } else {
    const sp = it.speed || 1, max = rec ? rec.dur : 1e9;
    if (G.side === 'R') it.dur = clamp(snapT(o.start + o.dur + dt, it.id) - o.start, 0.2, (max - o.in) / sp);
    else { let d = clamp(snapT(o.start + dt, it.id) - o.start, -o.in / sp, o.dur - 0.2); d = Math.max(d, -o.start); it.start = o.start + d; it.in = o.in + d * sp; it.dur = o.dur - d; }
  }
  changed();
  if (G.mode === 'trim' && k !== 'aud') { const r = rects().find((q) => q.id === it.id); if (r) peek(G.side === 'L' ? r.t0 + 1e-3 : (k === 'main' ? r.e.end : r.t1) - 0.02); } // la vista previa enseña justo dónde cae el corte
}
// lo que se abre al tocar la línea de tiempo aparece debajo del dedo: el «click» que manda después el navegador no es para eso
function noGhost() {
  const f = (e) => { e.stopPropagation(); e.preventDefault(); }; addEventListener('click', f, { capture: true, once: true }); setTimeout(() => removeEventListener('click', f, true), 350);
}
function end(x, y) {
  if (!G) return;
  if (G.mode === 'tap' && !G.moved) {
    clearTimeout(G.wait); const hh = hit(x, y);
    if (!hh) select(null);
    else if (hh.type === 'item' && hh.r.k === 'song') { noGhost(); TL.onTapSong?.(); }
    else if (hh.type === 'item') select({ k: hh.r.k, id: hh.r.id });
    else if (hh.type === 'tr') { noGhost(); TL.onTapTransition?.(hh.i); }
    else if (hh.type === 'add') TL.onTapAdd && TL.onTapAdd();
  } else if (G.mode === 'order') { G.x = x; endOrder(); }
  drop();
}
let pinch = null;
function onTouchStart(e) {
  hold = true;
  if (e.touches.length === 2) { e.preventDefault(); drop(); const [a, b] = e.touches; pinch = { d: Math.max(10, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), pps: S.pps }; return; }
  if (e.touches.length !== 1) return;
  const p = local(e.touches[0]); if (begin(p.x, p.y)) e.preventDefault();
}
function onTouchMove(e) {
  if (pinch && e.touches.length === 2) { e.preventDefault(); const [a, b] = e.touches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); S.pps = clamp((pinch.pps * d) / pinch.d, 6, 600); updateSpacer(); syncScroll(); draw(true); return; }
  if (!G) return; const p = local(e.touches[0]);
  if (G.mode === 'tap') { if (!G.moved && Math.hypot(p.x - G.x0, p.y - G.y0) > 8) { G.moved = true; clearTimeout(G.wait); } return; }
  if (e.cancelable) e.preventDefault(); moveTo(p.x);
}
function onTouchEnd(e) {
  if (!e.touches.length) hold = false;
  if (pinch) { if (e.touches.length < 2) pinch = null; drop(); return; }
  if (!G) return; const p = local(e.changedTouches[0]);
  if (G.mode !== 'tap' && e.cancelable) e.preventDefault(); end(p.x, p.y);
}
function onPointerDown(e) {
  if (e.pointerType === 'touch' || e.button) return;
  const p = local(e), sl0 = sc.scrollLeft; begin(p.x, p.y, true); e.preventDefault(); hold = true;
  const mv = (ev) => { const q = local(ev); if (G && G.mode === 'tap') { if (Math.abs(q.x - p.x) > 4) { G.moved = true; clearTimeout(G.wait); } if (G.moved) sc.scrollLeft = sl0 - (q.x - p.x); } else moveTo(q.x); };
  const off = () => { hold = false; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); };
  const up = (ev) => { off(); const q = local(ev); end(q.x, q.y); }, no = () => { off(); drop(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no);
}
