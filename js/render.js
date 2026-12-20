// Compositor: dibuja un fotograma del proyecto en un canvas (vista previa y exportación usan el mismo código).
import { S, layoutMain, activeMain, ovDur, clamp, lerp } from './core.js';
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
export async function loadFonts(list) {
  if (!document.fonts) return;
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

// ---------- fondo ----------
let tiny = null, mid = null;
function drawBg(ctx, W, H, fr) {
  const bg = S.project.bg || {};
  if (bg.mode !== 'blur' || !fr) { ctx.fillStyle = bg.color || '#000'; ctx.fillRect(0, 0, W, H); return; }
  tiny ||= document.createElement('canvas'); mid ||= document.createElement('canvas');
  const tw = 18, th = Math.max(2, Math.round((tw * H) / W)), mw = 96, mh = Math.max(2, Math.round((mw * H) / W));
  if (tiny.width !== tw || tiny.height !== th) { tiny.width = tw; tiny.height = th; }
  if (mid.width !== mw || mid.height !== mh) { mid.width = mw; mid.height = mh; }
  const t = tiny.getContext('2d'), s = Math.max(tw / fr.w, th / fr.h);
  t.imageSmoothingQuality = 'high';
  t.drawImage(fr.el, (tw - fr.w * s) / 2, (th - fr.h * s) / 2, fr.w * s, fr.h * s);
  const m = mid.getContext('2d'); m.imageSmoothingQuality = 'high'; m.drawImage(tiny, 0, 0, mw, mh);
  ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(mid, 0, 0, W, H);
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, 0, W, H); ctx.restore();
}

// ---------- vídeo / foto ----------
function geomVisual(c, fr, W, H, isMain) {
  const sFit = (c.fit === 'cover' ? Math.max : Math.min)(W / fr.w, H / fr.h) * (isMain ? 1 : 1);
  return { w: fr.w * sFit * c.scale, h: fr.h * sFit * c.scale, cx: W / 2 + c.x * W, cy: H / 2 + c.y * H, rot: c.rot || 0 };
}
function drawVisual(ctx, W, H, c, local, fr, src, isMain, tx = {}) {
  if (!fr) return;
  const dur = (c.out - c.in) / (c.kind === 'image' ? 1 : c.speed);
  const g = geomVisual(c, fr, W, H, isMain), an = src.still && src.still(c) ? animAt({}, 0, dur, W, H) : animAt(c, local, dur, W, H);
  let k = an.s * (tx.s || 1);
  if (c.kb) { const p = clamp(local / dur, 0, 1); k *= c.kb === 1 ? 1 + 0.14 * p : 1.14 - 0.14 * p; }
  let el = fr.el; const adj = effAdj(c);
  if (!isNeutral(adj)) { const gc = grade(fr.el, fr.w, fr.h, adj, src.maxSide); if (gc) el = gc; }
  ctx.save();
  ctx.globalAlpha = clamp((c.op ?? 1) * an.a * (tx.a ?? 1), 0, 1);
  ctx.translate(g.cx + an.dx + (tx.dx || 0), g.cy + an.dy + (tx.dy || 0));
  ctx.rotate(((g.rot + an.r + (tx.r || 0)) * Math.PI) / 180);
  ctx.scale(c.flip ? -k : k, k);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(el, -g.w / 2, -g.h / 2, g.w, g.h);
  ctx.restore();
}

// ---------- texto, stickers y tarjeta de canción ----------
function textMetrics(ctx, o, W) {
  const px = o.size * W, lines = (o.upper ? o.text.toUpperCase() : o.text).split('\n');
  ctx.font = fontSpec(o, px);
  if ('letterSpacing' in ctx) ctx.letterSpacing = (o.spacing || 0) * px + 'px';
  const ws = lines.map((l) => ctx.measureText(l || ' ').width), lh = px * 1.2;
  return { px, lines, ws, lh, w: Math.max(...ws, px * 0.5), h: lines.length * lh };
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function drawTextBody(ctx, o, m, chars) {
  const { px, lines, ws, lh, w, h } = m, pad = px * 0.28;
  let left = Math.round(lines.reduce((a, l) => a + l.length, 0) * chars);
  const shown = lines.map((l) => { if (chars >= 1) return l; const s = l.slice(0, Math.max(0, left)); left -= l.length; return s; });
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
  if (img) ctx.drawImage(img, -w / 2 + pad, -h / 2 + pad, art, art); else { ctx.fillStyle = '#ddd'; ctx.fillRect(-w / 2 + pad, -h / 2 + pad, art, art); }
  ctx.restore();
  const tx = -w / 2 + pad * 2 + art, maxW = w - art - pad * 3.2;
  const fit = (s, f) => { ctx.font = f; if (ctx.measureText(s).width <= maxW) return s; while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s + '…'; };
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillStyle = '#111'; ctx.fillText(fit(o.title, `800 ${h * 0.25}px -apple-system,BlinkMacSystemFont,Montserrat,sans-serif`), tx, -h * 0.14);
  ctx.fillStyle = '#666'; ctx.fillText(fit(o.artist, `600 ${h * 0.2}px -apple-system,BlinkMacSystemFont,Montserrat,sans-serif`), tx, h * 0.18);
}
export function layerBox(ctx, o, W, H) {
  if (o.type === 'text') { const m = textMetrics(ctx, o, W), pad = m.px * 0.3; return { w: (m.w + pad * 2) * o.scale, h: (m.h + pad) * o.scale, m }; }
  if (o.type === 'sticker') { const s = o.size * W * o.scale; return { w: s * 1.1, h: s * 1.1 }; }
  if (o.type === 'song') { const b = songBox(W); return { w: b.w * o.scale, h: b.h * o.scale }; }
  return null;
}
function drawLayer(ctx, W, H, o, t, src) {
  const dur = o.dur, local = t - o.start, an = src.still && src.still(o) ? animAt({}, 0, dur, W, H) : animAt(o, local, dur, W, H);
  ctx.save();
  ctx.globalAlpha = clamp((o.op ?? 1) * an.a, 0, 1);
  ctx.translate(W / 2 + o.x * W + an.dx, H / 2 + o.y * H + an.dy);
  ctx.rotate(((o.rot + an.r) * Math.PI) / 180);
  ctx.scale(o.scale * an.s, o.scale * an.s);
  if (o.type === 'text') drawTextBody(ctx, o, textMetrics(ctx, o, W), an.chars);
  else if (o.type === 'sticker') { const px = o.size * W; ctx.font = `${px}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.emoji, 0, px * 0.04); }
  else if (o.type === 'song') drawSong(ctx, o, W, src);
  ctx.restore();
}

// ---------- fotograma completo ----------
export function drawFrame(ctx, W, H, t, src) {
  const p = S.project, L = layoutMain();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const am = activeMain(t, L);
  if (!am) { ctx.fillStyle = p.bg.color || '#000'; ctx.fillRect(0, 0, W, H); }
  else {
    const { a, b } = am, pr = am.p, la = t - a.start, lb = b ? t - b.start : 0;
    const fa = src.frame(a.c), fb = b && src.frame(b.c);
    const main = (e, fr, local, tx) => drawVisual(ctx, W, H, e.c, local, fr, src, true, tx);
    if (!b) { drawBg(ctx, W, H, fa); main(a, fa, la); }
    else {
      const dom = pr < 0.5 ? fa : fb, e = ease(pr);
      switch (am.type) {
        case 'black': case 'white': {
          drawBg(ctx, W, H, dom); if (pr < 0.5) main(a, fa, la); else main(b, fb, lb);
          ctx.fillStyle = am.type === 'black' ? '#000' : '#fff'; ctx.globalAlpha = 1 - Math.abs(pr - 0.5) * 2; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; break;
        }
        case 'slideL': drawBg(ctx, W, H, dom); main(a, fa, la, { dx: -e * W }); main(b, fb, lb, { dx: (1 - e) * W }); break;
        case 'slideU': drawBg(ctx, W, H, dom); main(a, fa, la, { dy: -e * H }); main(b, fb, lb, { dy: (1 - e) * H }); break;
        case 'zoom': drawBg(ctx, W, H, dom); main(a, fa, la, { s: 1 + e * 0.6, a: 1 - pr }); main(b, fb, lb, { s: 0.85 + 0.15 * e, a: pr }); break;
        case 'spin': drawBg(ctx, W, H, dom); if (pr < 0.5) main(a, fa, la, { r: e * 180, s: 1 - pr }); else main(b, fb, lb, { r: (e - 1) * 180, s: pr }); break;
        case 'wipe': case 'circle': {
          drawBg(ctx, W, H, fa); main(a, fa, la);
          ctx.save(); ctx.beginPath();
          if (am.type === 'wipe') ctx.rect(0, 0, W * e, H); else ctx.arc(W / 2, H / 2, (e * Math.hypot(W, H)) / 2, 0, Math.PI * 2);
          ctx.clip(); drawBg(ctx, W, H, fb); main(b, fb, lb); ctx.restore(); break;
        }
        default: drawBg(ctx, W, H, dom); main(a, fa, la); main(b, fb, lb, { a: pr });
      }
    }
  }
  for (const o of p.ovl) {
    if (t < o.start || t >= o.start + ovDur(o)) continue;
    if (o.type === 'media') drawVisual(ctx, W, H, o, t - o.start, src.frame(o), src, false);
    else drawLayer(ctx, W, H, o, t, src);
  }
  ctx.restore();
}

// caja de selección y prueba de toque (coordenadas del canvas)
export function boxOf(ctx, o, W, H, fr) {
  if (o.type === 'media' || !o.type) {
    if (!fr) return null; const g = geomVisual(o, fr, W, H, !o.type); return { cx: g.cx, cy: g.cy, w: g.w, h: g.h, rot: g.rot };
  }
  const b = layerBox(ctx, o, W, H); return { cx: W / 2 + o.x * W, cy: H / 2 + o.y * H, w: b.w, h: b.h, rot: o.rot };
}
export function inBox(b, x, y) {
  const a = (-b.rot * Math.PI) / 180, dx = x - b.cx, dy = y - b.cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= b.w / 2 + 12 && Math.abs(ly) <= b.h / 2 + 12;
}
