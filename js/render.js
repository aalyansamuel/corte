// Compositor: dibuja un fotograma del proyecto en un canvas (vista previa y exportación usan el mismo código).
import { S, layoutMain, activeMain, ovDur, clamp } from './core.js';
import { grade, isNeutral, ADJ_KEYS } from './gl.js';

export const FILTERS = [
  { id: 'none', n: 'Original', a: {} },
  { id: 'vivid', n: 'Vívido', a: { sat: 0.35, con: 0.12 } },
  { id: 'warm', n: 'Cálido', a: { warm: 0.45, sat: 0.08 } },
  { id: 'cool', n: 'Frío', a: { warm: -0.45, tint: 0.05 } },
  { id: 'golden', n: 'Dorado', a: { warm: 0.6, bri: 0.05, sat: 0.15, hl: -0.15 } },
  { id: 'summer', n: 'Verano', a: { sat: 0.22, warm: 0.2, bri: 0.06, con: 0.06 } },
  { id: 'cine', n: 'Cine', a: { con: 0.18, sat: -0.12, warm: 0.08, vig: 0.35, sh: -0.08 } },
  { id: 'vintage', n: 'Vintage', a: { sep: 0.35, fade: 0.35, con: -0.06, vig: 0.3 } },
  { id: 'soft', n: 'Suave', a: { fade: 0.45, sat: -0.1, con: -0.05 } },
  { id: 'dream', n: 'Ensueño', a: { bri: 0.08, con: -0.12, fade: 0.2, sat: 0.06, warm: 0.12 } },
  { id: 'neon', n: 'Neón', a: { sat: 0.5, con: 0.2, tint: -0.1, warm: -0.15 } },
  { id: 'bw', n: 'B/N', a: { gray: 1, con: 0.15 } },
  { id: 'noir', n: 'Noir', a: { gray: 1, con: 0.45, bri: -0.05, vig: 0.45 } },
  { id: 'crisp', n: 'Nítido', a: { shp: 0.6, con: 0.08 } },
];
export const ADJUST = [
  ['bri', 'Brillo'], ['con', 'Contraste'], ['sat', 'Saturación'], ['warm', 'Temperatura'], ['tint', 'Matiz'],
  ['hl', 'Luces'], ['sh', 'Sombras'], ['fade', 'Desvanecer'], ['vig', 'Viñeta'], ['shp', 'Nitidez'],
];
export function effAdj(c) {
  const f = FILTERS.find((x) => x.id === c.filter) || FILTERS[0], k = c.fint ?? 1, out = {};
  for (const key of ADJ_KEYS) out[key] = (f.a[key] || 0) * k + ((c.adj || {})[key] || 0);
  return out;
}
export const TRANSITIONS = [
  ['none', 'Ninguna'], ['fade', 'Fundido'], ['black', 'A negro'], ['white', 'Destello'], ['slideL', 'Deslizar'],
  ['slideU', 'Subir'], ['zoom', 'Zoom'], ['wipe', 'Barrido'], ['circle', 'Círculo'], ['spin', 'Giro'],
];
export const ANIMS = [
  ['none', 'Ninguna'], ['fade', 'Aparecer'], ['pop', 'Rebote'], ['zoomIn', 'Acercar'], ['zoomOut', 'Alejar'],
  ['slideU', 'Subir'], ['slideD', 'Bajar'], ['slideL', 'Lateral'], ['spin', 'Girar'], ['type', 'Escribir'],
];
export const FONTS = [
  { id: 'sys', n: 'Sistema', css: '-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif', w: [600, 800] },
  { id: 'Montserrat', n: 'Montserrat', css: 'Montserrat,sans-serif', w: [500, 800, 900] },
  { id: 'Anton', n: 'Anton', css: 'Anton,Impact,sans-serif', w: [400] },
  { id: 'Bebas Neue', n: 'Bebas', css: '"Bebas Neue",Impact,sans-serif', w: [400] },
  { id: 'Oswald', n: 'Oswald', css: 'Oswald,sans-serif', w: [600] },
  { id: 'Archivo Black', n: 'Archivo', css: '"Archivo Black",sans-serif', w: [400] },
  { id: 'Playfair Display', n: 'Playfair', css: '"Playfair Display",Georgia,serif', w: [700] },
  { id: 'serif', n: 'Clásica', css: 'ui-serif,"New York",Georgia,serif', w: [700] },
  { id: 'Pacifico', n: 'Pacifico', css: 'Pacifico,cursive', w: [400] },
  { id: 'Caveat', n: 'Caveat', css: 'Caveat,cursive', w: [700] },
  { id: 'Permanent Marker', n: 'Rotulador', css: '"Permanent Marker",cursive', w: [400] },
  { id: 'mono', n: 'Mono', css: 'ui-monospace,"SF Mono",Menlo,monospace', w: [700] },
];
export const fontOf = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
export function fontSpec(o, px) {
  const f = fontOf(o.font), w = f.w.reduce((b, x) => (Math.abs(x - o.weight) < Math.abs(b - o.weight) ? x : b), f.w[0]);
  return `${o.italic ? 'italic ' : ''}${w} ${px}px ${f.css}`;
}
// las fuentes de Google se piden después del arranque para no retrasar la primera pantalla
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Anton&family=Archivo+Black&family=Bebas+Neue&family=Caveat:wght@700&family=Montserrat:wght@500;800;900&family=Oswald:wght@600&family=Pacifico&family=Permanent+Marker&family=Playfair+Display:ital,wght@0,700;1,700&display=swap';
let fontP = null, fontRev = 0;
export const fontCss = () => (fontP ||= new Promise((res) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_CSS; l.onload = l.onerror = res; setTimeout(res, 4000); document.head.append(l); }));
if (document.fonts) document.fonts.addEventListener('loadingdone', () => fontRev++);
export async function loadFonts(list) {
  if (!document.fonts || !list.length) return;
  await fontCss();
  await Promise.all(list.map((o) => document.fonts.load(fontSpec(o, 40), o.text || 'Ab').catch(() => {})));
}

// ---------- qué clips de vídeo hay que mostrar en t ----------
export function visualsAt(t, L = layoutMain()) {
  const out = [], am = activeMain(t, L);
  const push = (e, start, c) => { const local = clamp(t - start, 0, Math.max(0, (c.out - c.in) / (c.kind === 'image' ? 1 : c.speed))); out.push({ c, local, srcT: c.kind === 'image' ? 0 : c.in + local * c.speed }); };
  if (am) { push(am.a, am.a.start, am.a.c); if (am.b) push(am.b, am.b.start, am.b.c); }
  for (const o of S.project.ovl) if (o.type === 'media' && t >= o.start && t < o.start + ovDur(o)) push(null, o.start, o);
  return out;
}

const ease = (p) => 1 - Math.pow(1 - p, 3);
const back = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
// estado de animación (entrada/salida) en el instante local
export function animAt(o, local, dur, W, H) {
  const st = { a: 1, s: 1, dx: 0, dy: 0, r: 0, chars: 1 };
  const d = Math.min(o.anDur || 0.4, dur / 2);
  const apply = (kind, p) => {
    const e = ease(p);
    switch (kind) {
      case 'fade': st.a *= p; break;
      case 'pop': st.s *= 0.35 + 0.65 * back(p); st.a *= Math.min(1, p * 2.5); break;
      case 'zoomIn': st.s *= 0.55 + 0.45 * e; st.a *= p; break;
      case 'zoomOut': st.s *= 1.5 - 0.5 * e; st.a *= p; break;
      case 'slideU': st.dy += (1 - e) * 0.14 * H; st.a *= p; break;
      case 'slideD': st.dy -= (1 - e) * 0.14 * H; st.a *= p; break;
      case 'slideL': st.dx += (1 - e) * 0.25 * W; st.a *= p; break;
      case 'spin': st.r += (1 - e) * -120; st.s *= 0.5 + 0.5 * e; st.a *= p; break;
      case 'type': st.chars = p; break;
    }
  };
  if (o.anIn && o.anIn !== 'none' && local < d) apply(o.anIn, clamp(local / d, 0, 1));
  if (o.anOut && o.anOut !== 'none' && local > dur - d) apply(o.anOut === 'type' ? 'fade' : o.anOut, clamp((dur - local) / d, 0, 1));
  return st;
}

const moving = (o, local, dur) => { // ¿está el elemento en plena animación?
  const d = Math.min(o.anDur || 0.4, dur / 2);
  return (o.anIn && o.anIn !== 'none' && local < d) || (o.anOut && o.anOut !== 'none' && local > dur - d) || !!o.kb;
};
// { key: qué elementos se ven, dyn: algo se mueve, vids: clips de vídeo activos }
export function frameState(t, L = layoutMain()) {
  const am = activeMain(t, L), st = { key: '', dyn: false, vids: [] };
  if (am) {
    st.key = am.a.c.id; if (am.a.c.kind === 'video') st.vids.push(am.a.c.id);
    if (am.b) { st.dyn = true; if (am.b.c.kind === 'video') st.vids.push(am.b.c.id); } else st.dyn = moving(am.a.c, t - am.a.start, am.a.d);
  }
  for (const o of S.project.ovl) {
    const d = ovDur(o); if (t < o.start || t >= o.start + d) continue;
    st.key += '|' + o.id; if (o.type === 'media' && o.kind === 'video') st.vids.push(o.id);
    if (!st.dyn && moving(o, t - o.start, d)) st.dyn = true;
  }
  return st;
}

// ---------- fondo ----------
let group = null, tiny = null, mid = null, lastBg = { id: null, at: 0 };
const stillBg = new Map();
function drawBg(ctx, W, H, fr, src, alpha = 1) {
  const bg = S.project.bg || {}, im = bg.mode === 'image' && bg.mid && src.back(bg.mid);
  if (im) { const s = Math.max(W / im.width, H / im.height), w = im.width * s, h = im.height * s; ctx.globalAlpha = 1; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); return; }
  if (bg.mode !== 'blur' || !fr) { ctx.globalAlpha = 1; ctx.fillStyle = bg.color || '#000'; ctx.fillRect(0, 0, W, H); return; }
  if (fr.orig) { const o = src.img(fr.orig); if (o) fr = { el: o, w: o.width, h: o.height, still: fr.orig }; } // a una foto recortada le hace de fondo la original
  ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingQuality = 'high';
  if (fr.still) { // el fondo de una foto no cambia: se calcula una vez
    const key = fr.still + ':' + W + 'x' + H; let c = stillBg.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = W; c.height = H; paintBlur(c.getContext('2d'), W, H, fr); stillBg.set(key, c); if (stillBg.size > 2) stillBg.delete(stillBg.keys().next().value); }
    ctx.drawImage(c, 0, 0);
  } else paintBlur(ctx, W, H, fr);
  ctx.restore();
}
function paintBlur(ctx, W, H, fr) {
  tiny ||= document.createElement('canvas'); mid ||= document.createElement('canvas');
  const tw = 18, th = Math.max(2, Math.round((tw * H) / W)), mw = 96, mh = Math.max(2, Math.round((mw * H) / W));
  if (tiny.width !== tw || tiny.height !== th) { tiny.width = tw; tiny.height = th; lastBg.id = null; }
  if (mid.width !== mw || mid.height !== mh) { mid.width = mw; mid.height = mh; lastBg.id = null; }
  const now = performance.now();
  if (!fr.bgId || lastBg.id !== fr.bgId || now - lastBg.at > 90) { // en la vista previa el desenfoque se renueva ~11 veces por segundo
    const t = tiny.getContext('2d'), s = Math.max(tw / fr.w, th / fr.h), x = (tw - fr.w * s) / 2, y = (th - fr.h * s) / 2;
    t.fillStyle = '#000'; t.fillRect(0, 0, tw, th); t.imageSmoothingQuality = 'high'; put(t, fr, x, y, fr.w * s, fr.h * s); // la base negra evita que asome el clip anterior tras una imagen con transparencia
    const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(tiny, 0, 0, mw, mh);
    lastBg.id = fr.bgId || null; lastBg.at = now;
  }
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(mid, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H);
}
// dibuja un fotograma: muestra de vídeo descodificada (directa) o cualquier imagen
const put = (ctx, fr, x, y, w, h) => (fr.sample ? fr.sample.draw(ctx, x, y, w, h) : ctx.drawImage(fr.el, x, y, w, h));

// ---------- vídeo / foto ----------
function geomVisual(c, fr, W, H) {
  const sFit = (c.fit === 'cover' ? Math.max : Math.min)(W / fr.w, H / fr.h);
  return { w: fr.w * sFit * c.scale, h: fr.h * sFit * c.scale, cx: W / 2 + c.x * W, cy: H / 2 + c.y * H, rot: c.rot || 0 };
}
// tamaño máximo (px) al que se verá una foto: se prepara a esa medida una sola vez
export function shownSize(c, w, h, W, H) { const g = geomVisual(c, { w, h }, W, H), k = c.kb ? 1.3 : 1; return Math.max(g.w, g.h) * k; }
// ¿tapa este clip todo el lienzo? Entonces el fondo borroso no se ve y no hace falta pintarlo
function covers(c, fr, W, H, an) {
  if (!fr || !fr.opaque || an.a < 1 || (c.op ?? 1) < 1 || (c.rot || 0) % 180 || an.r) return false;
  const g = geomVisual(c, fr, W, H), k = Math.min(1, an.s), w = (g.w * k) / 2 + 0.6, h = (g.h * k) / 2 + 0.6, x = g.cx + an.dx, y = g.cy + an.dy;
  return x - w <= 0 && x + w >= W && y - h <= 0 && y + h >= H;
}
// filtros sobre fotos: el resultado se guarda, solo se recalcula si cambian los ajustes
const graded = new Map();
function gradeStill(fr, adj, side) {
  const key = fr.still + '|' + side + '|' + ADJ_KEYS.map((k) => (adj[k] || 0).toFixed(3)).join();
  let e = graded.get(key);
  if (e && e.cv) { graded.delete(key); graded.set(key, e); return e.cv; }
  const w = fr.el.width || fr.w, h = fr.el.height || fr.h, gc = grade(fr.el, w, h, adj, side, fr.opaque, fr.still); if (!gc) return null;
  if (!e) { graded.set(key, { cv: null }); if (!fr.now) return gc; } // la copia se hace a la segunda (no mientras se mueve un deslizador)
  const cv = document.createElement('canvas'); cv.width = gc.width; cv.height = gc.height; cv.getContext('2d').drawImage(gc, 0, 0); graded.set(key, { cv });
  while (graded.size > (cv.width * cv.height > 3e6 ? 2 : 6)) graded.delete(graded.keys().next().value); return cv;
}
export const clearCaches = () => { graded.clear(); stillBg.clear(); layers.clear(); lastBg.id = null; };
const IDLE = { a: 1, s: 1, dx: 0, dy: 0, r: 0, chars: 1 };
const animOf = (src, c, local, dur, W, H) => (src.still && src.still(c) ? IDLE : animAt(c, local, dur, W, H));
function drawVisual(ctx, W, H, c, local, fr, src, an, tx = {}) {
  if (!fr) return;
  const dur = (c.out - c.in) / (c.kind === 'image' ? 1 : c.speed), g = geomVisual(c, fr, W, H);
  an ||= animOf(src, c, local, dur, W, H);
  const alpha = clamp((c.op ?? 1) * an.a * (tx.a ?? 1), 0, 1); if (alpha <= 0) return;
  let k = an.s * (tx.s || 1);
  if (c.kb) { const p = clamp(local / dur, 0, 1); k *= c.kb === 1 ? 1 + 0.14 * p : 1.14 - 0.14 * p; }
  let f = fr; const adj = effAdj(c);
  if (!isNeutral(adj)) {
    const side = src.exact ? src.maxSide : Math.min(src.maxSide, Math.ceil(Math.max(g.w, g.h) / 64) * 64), gc = fr.still ? gradeStill(fr, adj, side) : grade(fr.el, fr.el.videoWidth || fr.el.width || fr.w, fr.el.videoHeight || fr.el.height || fr.h, adj, side, fr.opaque, fr.rev);
    if (gc) f = { el: gc };
  }
  const rot = g.rot + an.r + (tx.r || 0), cx = g.cx + an.dx + (tx.dx || 0), cy = g.cy + an.dy + (tx.dy || 0);
  ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingQuality = src.fast ? 'low' : 'high';
  if (!rot && !c.flip) {
    const w = g.w * k, h = g.h * k; let x = cx - w / 2, y = cy - h / 2;
    // ya está a su tamaño exacto: se copia píxel a píxel, sin volver a suavizar
    if (f.el && !f.el.videoWidth && Math.abs(f.el.width - w) < 1 && Math.abs(f.el.height - h) < 1) ctx.drawImage(f.el, Math.round(x), Math.round(y)); else put(ctx, f, x, y, w, h);
  } else { ctx.translate(cx, cy); ctx.rotate((rot * Math.PI) / 180); ctx.scale(c.flip ? -k : k, k); put(ctx, f, -g.w / 2, -g.h / 2, g.w, g.h); }
  ctx.restore();
}

// ---------- texto, stickers y tarjeta de canción ----------
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;
const letters = (s) => (seg ? Array.from(seg.segment(s), (x) => x.segment) : Array.from(s));
const measured = new Map();
function textMetrics(ctx, o, W) {
  const px = o.size * W, key = [W, o.text, o.font, o.weight, o.italic, o.upper, o.size, o.spacing, fontRev].join('¦');
  ctx.font = fontSpec(o, px);
  if ('letterSpacing' in ctx) ctx.letterSpacing = (o.spacing || 0) * px + 'px';
  let m = measured.get(key); if (m) return m;
  const max = W * 0.94, wide = (s) => ctx.measureText(s).width, lines = []; // lo que no cabe a lo ancho pasa a la línea siguiente
  for (const l of (o.upper ? o.text.toUpperCase() : o.text).split('\n')) {
    if (wide(l) <= max) { lines.push(l); continue; }
    let cur = '';
    for (const w of l.match(/\S+\s*|\s+/g) || []) {
      if (cur && wide((cur + w).trimEnd()) > max) { lines.push(cur.trimEnd()); cur = ''; }
      if (wide(w.trimEnd()) <= max) { cur += w; continue; }
      for (const c of letters(w)) { if (cur && wide(cur + c) > max) { lines.push(cur); cur = ''; } cur += c; } // una palabra larguísima se parte
    }
    lines.push(cur.trimEnd());
  }
  const ws = lines.map((l) => wide(l || ' ')), lh = px * 1.2;
  m = { px, lines, ws, lh, w: Math.max(...ws, px * 0.5), h: lines.length * lh }; measured.set(key, m); if (measured.size > 80) measured.delete(measured.keys().next().value); return m;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function drawTextBody(ctx, o, m, chars) {
  const { px, lines, ws, lh, w, h } = m, pad = px * 0.28;
  let shown = lines;
  if (chars < 1) { const ls = lines.map(letters); let left = Math.round(ls.reduce((a, l) => a + l.length, 0) * chars); shown = ls.map((l) => { const s = l.slice(0, Math.max(0, left)).join(''); left -= l.length; return s; }); }
  ctx.textBaseline = 'middle';
  const xOf = (i) => (o.align === 'left' ? -w / 2 : o.align === 'right' ? w / 2 - ws[i] : -ws[i] / 2);
  if (o.bgMode === 'block' && shown.some(Boolean)) { ctx.fillStyle = o.bgColor; rr(ctx, -w / 2 - pad, -h / 2 - pad * 0.6, w + pad * 2, h + pad * 1.2, px * 0.3); ctx.fill(); }
  shown.forEach((l, i) => {
    if (o.bgMode !== 'line' || !l.trim()) return;
    const y = -h / 2 + lh * (i + 0.5), x = xOf(i), sw = chars >= 1 ? ws[i] : ctx.measureText(l).width;
    ctx.fillStyle = o.bgColor; rr(ctx, x - pad, y - lh / 2, sw + pad * 2, lh, px * 0.26); ctx.fill();
  });
  shown.forEach((s, i) => {
    if (!s) return;
    const y = -h / 2 + lh * (i + 0.5) + px * 0.04, x = xOf(i);
    ctx.textAlign = 'left';
    if (o.stroke > 0) { ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.lineWidth = o.stroke * px * 0.22; ctx.strokeStyle = o.strokeColor; ctx.strokeText(s, x, y); }
    ctx.save();
    if (o.glow) { ctx.shadowColor = o.color; ctx.shadowBlur = px * 0.45; }
    else if (o.shadow && o.bgMode === 'none') { ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = px * 0.14; ctx.shadowOffsetY = px * 0.04; }
    ctx.fillStyle = o.color; ctx.fillText(s, x, y);
    if (o.glow) ctx.fillText(s, x, y);
    ctx.restore();
  });
}
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
function songBox(W) { return { w: W * 0.64, h: W * 0.15 }; }
function drawSong(ctx, o, W, src) {
  const { w, h } = songBox(W), r = h * 0.22, pad = h * 0.14, art = h - pad * 2;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = h * 0.25; ctx.fillStyle = '#fff'; rr(ctx, -w / 2, -h / 2, w, h, r); ctx.fill(); ctx.restore();
  const img = o.artMid && src.img(o.artMid);
  ctx.save(); rr(ctx, -w / 2 + pad, -h / 2 + pad, art, art, r * 0.6); ctx.clip();
  if (img) ctx.drawImage(img, -w / 2 + pad, -h / 2 + pad, art, art); else { ctx.fillStyle = '#ff375f'; ctx.fillRect(-w / 2 + pad, -h / 2 + pad, art, art); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${art * 0.6}px sans-serif`; ctx.fillText('♪', -w / 2 + pad + art / 2, -h / 2 + pad + art * 0.54); }
  ctx.restore();
  const tx = -w / 2 + pad * 2 + art, maxW = w - art - pad * 3.2;
  const fit = (s, f) => { ctx.font = f; if (ctx.measureText(s).width <= maxW) return s; while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; };
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillStyle = '#111'; ctx.fillText(fit(o.title, `800 ${h * 0.25}px -apple-system,BlinkMacSystemFont,Montserrat,sans-serif`), tx, -h * 0.14);
  ctx.fillStyle = '#666'; ctx.fillText(fit(o.artist, `600 ${h * 0.2}px -apple-system,BlinkMacSystemFont,Montserrat,sans-serif`), tx, h * 0.18);
}
export function layerBox(ctx, o, W, H) {
  if (o.type === 'text') { ctx.save(); const m = textMetrics(ctx, o, W), pad = m.px * 0.3; ctx.restore(); return { w: (m.w + pad * 2) * o.scale, h: (m.h + pad) * o.scale, m }; }
  if (o.type === 'sticker') { const s = o.size * W * o.scale; return { w: s * 1.1, h: s * 1.1 }; }
  if (o.type === 'song') { const b = songBox(W); return { w: b.w * o.scale, h: b.h * o.scale }; }
  return null;
}
function paintLayer(ctx, o, W, src, chars) {
  if (o.type === 'text') drawTextBody(ctx, o, textMetrics(ctx, o, W), chars);
  else if (o.type === 'sticker') { const px = o.size * W; ctx.font = `${px}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.emoji, 0, px * 0.04); }
  else if (o.type === 'song') drawSong(ctx, o, W, src);
}
// Sombras, contornos y brillos son caros: cada capa se dibuja una vez en su propia imagen y se reutiliza
const layers = new Map(); // por elemento; siguen valiendo al deshacer
const keepLayer = (id, v) => { layers.set(id, v); if (layers.size > 30) { const k = layers.keys().next().value, c = layers.get(k)?.cv; if (c) c.width = c.height = 0; layers.delete(k); } return v; };
function layerImage(ctx, o, W, H, src) {
  const key = [W, o.scale, o.rot, !!o.flip, fontRev, o.type === 'text' ? [o.text, o.font, o.weight, o.italic, o.upper, o.size, o.color, o.align, o.spacing, o.stroke, o.strokeColor, o.bgMode, o.bgColor, o.shadow, o.glow].join('¦') : o.type === 'sticker' ? o.emoji + o.size : [o.title, o.artist, o.artMid, !!(o.artMid && src.img(o.artMid))].join('¦')].join('|');
  const e = layers.get(o.id);
  if (e && e.key === key) { if (e.cv) return e; } else { keepLayer(o.id, { key }); if (!src.exact) return null; } // a la segunda vez igual, se guarda
  const b = layerBox(ctx, o, W, H), px = (o.size || 0) * W * o.scale, m = o.type === 'song' ? b.h * 0.6 : px * (o.glow ? 1.3 : 0.7) + (o.stroke || 0) * px * 0.15 + 4, a = (o.rot * Math.PI) / 180;
  const bw = b.w + m * 2, bh = b.h + m * 2, w = Math.ceil(Math.abs(bw * Math.cos(a)) + Math.abs(bh * Math.sin(a))), h = Math.ceil(Math.abs(bw * Math.sin(a)) + Math.abs(bh * Math.cos(a)));
  if (w * h > W * H * 2.5) return null; // demasiado grande: se dibuja directamente
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), cx = Math.round(w / 2), cy = Math.round(h / 2);
  x.translate(cx, cy); x.rotate(a); x.scale(o.flip ? -o.scale : o.scale, o.scale); paintLayer(x, o, W, src, 1);
  return keepLayer(o.id, { key, cv, cx, cy });
}
function drawLayer(ctx, W, H, o, t, src) {
  const an = animOf(src, o, t - o.start, o.dur, W, H), alpha = clamp((o.op ?? 1) * an.a, 0, 1); if (alpha <= 0) return;
  const x = W / 2 + o.x * W + an.dx, y = H / 2 + o.y * H + an.dy, im = an.chars < 1 ? null : layerImage(ctx, o, W, H, src);
  ctx.save(); ctx.globalAlpha = alpha;
  if (im && an.s === 1 && !an.r) { const still = !an.dx && !an.dy; ctx.drawImage(im.cv, still ? Math.round(x) - im.cx : x - im.cx, still ? Math.round(y) - im.cy : y - im.cy); }
  else if (im) { ctx.translate(x, y); ctx.rotate((an.r * Math.PI) / 180); ctx.scale(an.s, an.s); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(im.cv, -im.cx, -im.cy); }
  else { ctx.translate(x, y); ctx.rotate(((o.rot + an.r) * Math.PI) / 180); ctx.scale(o.scale * an.s * (o.flip ? -1 : 1), o.scale * an.s); paintLayer(ctx, o, W, src, an.chars); }
  ctx.restore();
}

// ---------- fotograma completo ----------
export function drawFrame(ctx, W, H, t, src) {
  const p = S.project, L = layoutMain();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const am = activeMain(t, L);
  if (!am) drawBg(ctx, W, H, null, src);
  else {
    const { a, b } = am, pr = am.p, la = t - a.start, lb = b ? t - b.start : 0;
    const fa = src.frame(a.c), fb = b && src.frame(b.c);
    const main = (e, fr, local, tx) => drawVisual(ctx, W, H, e.c, local, fr, src, null, tx);
    if (!b) { const an = animOf(src, a.c, la, a.d, W, H); if (!covers(a.c, fa, W, H, an)) drawBg(ctx, W, H, fa, src); drawVisual(ctx, W, H, a.c, la, fa, src, an); }
    else {
      const dom = pr < 0.5 ? fa : fb, e = ease(pr);
      // un clip con su fondo, como una sola imagen (desplazada)
      const whole = (c, en, fr, local, dx = 0, dy = 0) => { const an = animOf(src, en.c, local, en.d, W, H); c.save(); c.translate(Math.round(dx), Math.round(dy)); if (!covers(en.c, fr, W, H, an)) drawBg(c, W, H, fr, src); drawVisual(c, W, H, en.c, local, fr, src, an); c.restore(); };
      switch (am.type) {
        case 'black': case 'white': {
          if (pr < 0.5) whole(ctx, a, fa, la); else whole(ctx, b, fb, lb);
          ctx.fillStyle = am.type === 'black' ? '#000' : '#fff'; ctx.globalAlpha = 1 - Math.abs(pr - 0.5) * 2; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; break;
        }
        case 'slideL': whole(ctx, a, fa, la, -Math.round(e * W)); whole(ctx, b, fb, lb, W - Math.round(e * W)); break;
        case 'slideU': whole(ctx, a, fa, la, 0, -Math.round(e * H)); whole(ctx, b, fb, lb, 0, H - Math.round(e * H)); break;
        case 'zoom': drawBg(ctx, W, H, fa, src); drawBg(ctx, W, H, fb, src, pr); main(a, fa, la, { s: 1 + e * 0.6, a: 1 - pr }); main(b, fb, lb, { s: 0.85 + 0.15 * e, a: pr }); break;
        case 'spin': drawBg(ctx, W, H, dom, src); if (pr < 0.5) main(a, fa, la, { r: e * 180, s: 1 - pr }); else main(b, fb, lb, { r: (e - 1) * 180, s: pr }); break;
        case 'wipe': case 'circle': {
          whole(ctx, a, fa, la); ctx.save(); ctx.beginPath();
          if (am.type === 'wipe') ctx.rect(0, 0, W * e, H); else ctx.arc(W / 2, H / 2, (e * Math.hypot(W, H)) / 2, 0, Math.PI * 2);
          ctx.clip(); whole(ctx, b, fb, lb); ctx.restore(); break;
        }
        default: { // fundido: el segundo clip se compone aparte, con su fondo, y aparece entero sobre el primero
          whole(ctx, a, fa, la);
          if (fb && covers(b.c, fb, W, H, IDLE) && (!b.c.anIn || b.c.anIn === 'none')) { main(b, fb, lb, { a: pr }); break; }
          group ||= document.createElement('canvas'); if (group.width !== W || group.height !== H) { group.width = W; group.height = H; }
          const x = group.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; whole(x, b, fb, lb); ctx.globalAlpha = pr; ctx.drawImage(group, 0, 0); ctx.globalAlpha = 1;
        }
      }
    }
  }
  for (const o of p.ovl) {
    if (t < o.start || t >= o.start + ovDur(o)) continue;
    if (o.type === 'media') drawVisual(ctx, W, H, o, t - o.start, src.frame(o), src);
    else drawLayer(ctx, W, H, o, t, src);
  }
  ctx.restore();
}

// caja de selección y prueba de toque (coordenadas del canvas)
export function boxOf(ctx, o, W, H, fr) {
  if (o.type === 'media' || !o.type) {
    if (!fr) return null; const g = geomVisual(o, fr, W, H); return { cx: g.cx, cy: g.cy, w: g.w, h: g.h, rot: g.rot };
  }
  const b = layerBox(ctx, o, W, H); return { cx: W / 2 + o.x * W, cy: H / 2 + o.y * H, w: b.w, h: b.h, rot: o.rot };
}
export function inBox(b, x, y) {
  const a = (-b.rot * Math.PI) / 180, dx = x - b.cx, dy = y - b.cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= b.w / 2 + 12 && Math.abs(ly) <= b.h / 2 + 12;
}
