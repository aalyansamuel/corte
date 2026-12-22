// Selector de fragmento. La canción se desliza bajo un marco fijo y se puede ir a cualquier parte: deslizando la onda, tocándola,
// arrastrando el cabezal o con la tira de abajo, que es la canción entera. Los tiradores del marco cambian cuánto suena.
// La onda se dibuja una sola vez: al deslizarla o al sonar solo se mueven capas, sin volver a pintar nada.
import { S, bus, h, icon, touch, changed, select, toast, projDur, mkAudio, mkSong, ac, unlockAudio, afterPaint, clamp, lerp } from './core.js';
import { openSheet, closeSheet, seg, toggle, btn } from './kit.js';
import { getAudioBuffer, computePeaks } from './media.js';

const clock = (t) => { const d = Math.round(t * 10), m = Math.floor(d / 600), s = Math.floor((d % 600) / 10); return `${m}:${String(s).padStart(2, '0')},${d % 10}`; };
const secs = (t) => (Math.round(t * 10) / 10).toFixed(1).replace('.', ',') + ' s';

// energía de la canción en `n` barras, de 0 a 1: se reparte entre lo más suave y lo más fuerte para que se distingan las partes
function levels(pk, n) {
  const out = new Float32Array(n), k = pk.length / n;
  for (let i = 0; i < n; i++) { const a = i * k, b = Math.max(a + 1, a + k); let s = 0, c = 0; for (let j = Math.floor(a); j < b && j < pk.length; j++) { s += pk[j]; c++; } out[i] = c ? s / c : 0; }
  const q = Float32Array.from(out).sort(), lo = q[Math.floor(n * 0.04)] * 0.85, hi = Math.max(q[Math.floor(n * 0.985)], lo + 0.02);
  for (let i = 0; i < n; i++) out[i] = Math.pow(clamp((out[i] - lo) / (hi - lo), 0, 1), 1.25);
  return out;
}
function bars(cv, W, H, dpr, lv, from, step, thick, col, x0 = 0) { // barras redondeadas a partir de la número `from`
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = col; x.beginPath();
  for (let i = Math.max(0, from), p = x0 + (i - from) * step; i < lv.length && p < W; i++, p += step) { const b = Math.max(thick, lv[i] * (H - 14)), y = (H - b) / 2; if (x.roundRect) x.roundRect(p, y, thick, b, thick / 2); else x.rect(p, y, thick, b); }
  x.fill();
}

export async function openFragment(m, { startAt = null, editId = null, quick = false, back = null } = {}) {
  const pid = S.project?.id, ab = await getAudioBuffer(m); if (!pid || S.project?.id !== pid) return; if (!ab) return toast('No se pudo leer el audio');
  if (!m.peaks) computePeaks(m);
  const edit = editId && S.project.aud.find((a) => a.id === editId), total = ab.duration, sp = edit?.speed || 1, T = projDur(), MIN = Math.min(0.5, total);
  const start = edit ? edit.start : startAt != null ? startAt : S.project.aud.length && S.t < T - 0.5 ? S.t : 0; // la primera canción, desde el principio; las demás, en el cabezal
  const projLen = Math.max(0, T - start) * sp; // lo que falta hasta el final del vídeo, medido en la canción
  let len = edit ? Math.min(edit.dur * sp, total) : clamp(projLen > 0.5 && !quick ? projLen : 15, Math.min(1, total), total), from = clamp(edit ? edit.in : total > 40 ? total * 0.3 : 0, 0, total - len);
  let sticker = false;

  // ---------- piezas ----------
  const el = (c, ...k) => h('div', { class: c }, ...k), cv = h('canvas'), inn = el('fr-in', cv), sc = el('fr-scroll', inn), ph = h('i', { class: 'fr-ph' });
  const hl = h('i', { class: 'l' }), hr = h('i', { class: 'r' }), box = el('fr-box', hl, hr), dl = el('fr-dim'), dr = el('fr-dim'), wave = el('fr-wave', sc, dl, dr, box, ph);
  const tA = h('span'), tL = h('b'), tB = h('span'), times = el('fr-times', tA, tL, tB), mcv = h('canvas'), win = h('i', { class: 'win' }), mph = h('i', { class: 'mph' }), map = el('fr-map', mcv, win, mph);
  const go = h('button', { class: 'fr-play', 'aria-label': 'Escuchar', onclick: () => (src ? halt() : play(pos >= from - 0.01 && pos < from + len - 0.05 ? pos : from)) }, icon('play'));

  // ---------- medidas ----------
  let w = 0, mw = 0, pps = 1, pad = 0, L = 0, set = 0, cx = -1e9, lv = null, lvAt = 0, dpr = 1, col = '#fff', dim = '#999', glide = 0, goal = 0; // pad: hueco antes de la canción; L: borde izquierdo del marco
  const STEP = 5, HW = 104, HM = 34, room = () => total - len > 0.05;
  const shape = () => { box.style.left = L + 'px'; box.style.width = len * pps + 'px'; dl.style.width = Math.max(0, L) + 'px'; dr.style.left = L + len * pps + 'px'; };
  function paintWave(force) { // cubre algo más de dos anchos de pantalla: solo se rehace al acercarse a un borde o al cambiar la escala
    const W = Math.ceil(w * 2.2), sl = from * pps, end = cx + W; if (!force && lvAt === pps && !(sl - w * 0.2 < cx && cx > pad + 1) && !(sl + w * 1.2 > end && end < pad + total * pps)) return;
    if (lvAt !== pps) { lv = levels(m.peaks, Math.max(1, Math.round((total * pps) / STEP))); lvAt = pps; }
    const i0 = Math.max(0, Math.floor((sl - pad - w * 0.6) / STEP)); cx = pad + i0 * STEP; cv.style.width = W + 'px'; cv.style.height = HW + 'px'; cv.style.transform = `translateX(${cx}px)`; bars(cv, W, HW, dpr, lv, i0, STEP, 3, col);
  }
  function say() { // textos y tira de la canción entera
    const a = clock(from), b = clock(from + len), d = secs(len); if (tA.textContent !== a) tA.textContent = a; if (tB.textContent !== b) tB.textContent = b; if (tL.textContent !== d) tL.textContent = d;
    win.style.transform = `translateX(${(from / total) * mw}px)`; win.style.width = (len / total) * mw + 'px';
  }
  const head = () => { ph.style.transform = `translateX(${L + (pos - from) * pps - 1}px)`; mph.style.transform = `translateX(${(pos / total) * mw - 1}px)`; };
  function place(force) { // coloca todo según from, len, L y pps
    pad = L; inn.style.width = Math.ceil(L + total * pps + (w - L - len * pps)) + 'px'; sc.scrollLeft = set = from * pps; shape(); paintWave(force); say(); head();
  }
  const rest = () => { const f = Math.min(w * 0.62, w - 84); return { L: (w - f) / 2, pps: f / len }; };
  function measure() {
    const n = wave.clientWidth; if (!n || n === w) return; w = n; mw = map.clientWidth; dpr = Math.min(3, devicePixelRatio || 1); const css = getComputedStyle(document.documentElement); col = css.getPropertyValue('--ink').trim(); dim = css.getPropertyValue('--mut').trim();
    bars(mcv, mw, HM, dpr, levels(m.peaks, Math.floor(mw / 3)), 0, 3, 2, dim); mcv.style.width = mw + 'px'; mcv.style.height = HM + 'px'; ({ L, pps } = rest()); place(true);
  }
  // lleva el marco y la canción a su sitio con un movimiento corto
  function settle(f1 = from, done) {
    cancelAnimationFrame(glide); goal = f1; const L0 = L, p0 = pps, f0 = from, a = rest(), t0 = performance.now(), D = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 220;
    const tick = () => { const p = Math.min(1, (performance.now() - t0) / D), e = 1 - Math.pow(1 - p, 3); L = lerp(L0, a.L, e); pps = p < 1 ? p0 * Math.pow(a.pps / p0, e) : a.pps; from = p < 1 ? lerp(f0, f1, e) : f1; place(); if (p < 1) glide = requestAnimationFrame(tick); else { glide = 0; done?.(); } }; tick();
  }

  // ---------- sonido ----------
  // El cabezal lo mueve el propio navegador con una animación, sin que la página trabaje en cada imagen
  let src = null, pos = from, t0 = 0, at = 0, till = 0, runs = [], shut = false;
  const now = () => { const c = ac(); return src ? clamp(at + c.currentTime - t0 - (c.outputLatency || 0), at, till) : pos; };
  const face = () => { go.replaceChildren(icon(src ? 'pause' : 'play')); go.setAttribute('aria-label', src ? 'Pausa' : 'Escuchar'); go.toggleAttribute('data-on', !!src); };
  function halt() { if (!src) return; const s = src; pos = now(); src = null; s.onended = null; try { s.stop(); } catch {} for (const r of runs) r.cancel(); runs = []; head(); face(); }
  function run() { // desde donde está sonando hasta el final del trozo
    for (const r of runs) r.cancel(); const p = now(), wait = Math.max(0, t0 - ac().currentTime + (ac().outputLatency || 0)) * 1000, o = { duration: Math.max(1, (till - p) * 1000), delay: wait, fill: 'both', easing: 'linear' }, X = (v) => [{ transform: `translateX(${v(p) - 1}px)` }, { transform: `translateX(${v(till) - 1}px)` }];
    runs = [ph.animate(X((t) => L + (t - from) * pps), o), mph.animate(X((t) => (t / total) * mw), o)];
  }
  function play(t) { // desde cualquier punto; al llegar al final del fragmento, vuelve a empezar
    if (shut) return; unlockAudio(); halt(); const c = ac(); at = pos = clamp(t, 0, total - 0.02); till = at < from + len - 0.02 ? from + len : total; const s = (src = c.createBufferSource()); s.buffer = ab; s.connect(c.destination);
    t0 = c.currentTime + 0.01; s.start(t0, at, till - at); s.onended = () => { if (src === s) { src = null; play(from); } }; face(); head();
    if (c.state === 'running') run(); else c.addEventListener('statechange', () => src === s && run(), { once: true });
  }

  // ---------- moverse por la canción ----------
  const still = () => { sc.style.overflowX = 'hidden'; void sc.offsetWidth; sc.style.overflowX = ''; }; // detiene la inercia del último deslizamiento
  let quiet = 0, down = false, h0 = null, dragged = 0;
  const steady = (finish) => { if (finish) still(); if (!glide) return; cancelAnimationFrame(glide); glide = 0; if (finish) from = goal; ({ L, pps } = rest()); place(); }; // si se toca a mitad de un movimiento, se queda ahí (o termina de golpe)
  const later = () => { clearTimeout(quiet); quiet = setTimeout(() => { if (down) return later(); play(from); }, 130); }; // al soltar, suena lo elegido
  sc.addEventListener('scroll', () => {
    if (glide || h0 || Math.abs(sc.scrollLeft - set) < 1.5) return; // lo ha movido la propia app
    set = NaN; halt(); from = clamp(sc.scrollLeft / pps, 0, total - len); pos = from; paintWave(); say(); head(); later();
  }, { passive: true });
  for (const [ev, v] of [['touchstart', true], ['touchend', false], ['touchcancel', false]]) sc.addEventListener(ev, () => { down = v; if (v) steady(); }, { passive: true });
  const timeAt = (x) => clamp((x - wave.getBoundingClientRect().left - pad + sc.scrollLeft) / pps, 0, total);
  const visit = (t) => { if (t >= from && t <= from + len) return play(t); halt(); pos = t; settle(clamp(t, 0, total - len), () => play(t)); }; // fuera del marco: esa parte viene al marco
  sc.addEventListener('click', (e) => { if (performance.now() - dragged > 60) visit(timeAt(e.clientX)); });
  const track = (node, begin, move, end) => { // arrastre que no compite con el desplazamiento
    node.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); node.setPointerCapture(e.pointerId); const g = begin(e); if (!g) return; const mv = (q) => move(g, q), up = () => { dragged = performance.now(); node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); end(g); }; node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up); });
  };
  sc.addEventListener('pointerdown', (e) => { // con ratón también se arrastra la onda
    if (e.pointerType !== 'mouse' || e.button) return; const x0 = e.clientX, s0 = sc.scrollLeft; down = true; const mv = (q) => { if (Math.abs(q.clientX - x0) > 3) dragged = 1e12; sc.scrollLeft = s0 - (q.clientX - x0); }, up = () => { down = false; if (dragged === 1e12) dragged = performance.now(); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  sc.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); sc.scrollLeft += e.deltaY; } }, { passive: false });
  // cabezal
  track(ph, (e) => { steady(true); halt(); return { x: e.clientX, pos }; }, (g, e) => { pos = clamp(g.pos + (e.clientX - g.x) / pps, 0, total); head(); }, () => play(pos));
  // tiradores: con imán en el final del vídeo
  const grip = (node, left) => track(node, (e) => { steady(true); halt(); h0 = { x: e.clientX, from, len, L }; return h0; }, (g, e) => {
    const d = (e.clientX - g.x) / pps; if (left) { from = clamp(g.from + d, 0, g.from + g.len - MIN); len = g.from + g.len - from; } else len = clamp(g.len + d, MIN, total - g.from);
    if (projLen > MIN && Math.abs(len - projLen) * pps < 7 && projLen <= (left ? g.from + g.len : total - g.from)) { len = projLen; if (left) from = g.from + g.len - len; }
    L = g.L + (from - g.from) * pps; pos = from; shape(); say(); head(); presets.paint(mark());
  }, () => { h0 = null; pad = L; settle(from, () => play(from)); });
  grip(hl, true); grip(hr, false);
  // la canción entera: tocar salta a esa parte; arrastrar la recorre
  track(map, (e) => {
    steady(true); halt(); const x = e.clientX - map.getBoundingClientRect().left, t = clamp((x / mw) * total, 0, total), inside = t >= from && t <= from + len;
    if (!room()) { pos = t; head(); return { seek: true }; } if (!inside) from = clamp(t, 0, total - len); pos = from; place(); return { x: e.clientX, from };
  }, (g, e) => { if (g.seek) { pos = clamp(((e.clientX - map.getBoundingClientRect().left) / mw) * total, 0, total); return head(); } from = clamp(g.from + ((e.clientX - g.x) / mw) * total, 0, total - len); pos = from; place(); }, () => play(pos));
  const nudge = (d) => h('button', { class: 'btn sm', 'aria-label': d < 0 ? 'Empezar un poco antes' : 'Empezar un poco después', onclick: () => { steady(true); from = clamp(from + d, 0, total - len); place(); play(from); } }, (d < 0 ? '−' : '+') + '0,1 s');

  // ---------- duraciones habituales ----------
  const list = (total > 45 ? [15, 30, 60] : [5, 10, 15]).filter((v) => v < total - 0.05).map((v) => [v, v + ' s']);
  if (projLen > 0.5 && projLen < total - 0.05 && !quick) list.unshift([+projLen.toFixed(3), 'Vídeo']); list.push([+total.toFixed(2), 'Entera']);
  const mark = () => list.find(([v]) => Math.abs(v - len) < 0.05)?.[0] ?? '', presets = seg(list, mark(), (v) => { steady(true); halt(); len = Math.min(+v, total); const f = clamp(from, 0, total - len); settle(f, () => play(f)); });

  const art = m.meta?.artMid && S.media.get(m.meta.artMid);
  const ro = new ResizeObserver(measure), away = () => document.hidden && halt(); document.addEventListener('visibilitychange', away);
  openSheet([art ? h('img', { class: 'fr-art', src: art.url, alt: '' }) : '', m.meta?.title || m.name, m.meta?.artist ? h('span', { class: 'mut', style: { fontWeight: 400 } }, '  ' + m.meta.artist) : ''], (b, f) => {
    b.append(wave, times, map, el('fr-ctl', nudge(-0.1), go, nudge(0.1)), presets, (m.meta?.online || m.meta?.artMid) && !edit ? toggle('Añadir sticker con la portada', () => sticker, (v) => (sticker = v), { undo: false }) : '');
    f.append(btn(edit ? 'Guardar' : 'Usar este fragmento', () => {
      halt(); if (S.project?.id !== pid) return closeSheet(); cancelAnimationFrame(glide); touch();
      const now = edit && S.project.aud.find((a) => a.id === editId);
      if (now) { now.in = from; now.dur = len / sp; }
      else {
        const a = { ...mkAudio(m, start), in: from, dur: len, name: m.meta?.title || m.name }; S.project.aud.push(a);
        if (quick) { const n = S.project.main.length; for (const c of S.project.main) if (c.kind === 'image') c.out = Math.max(0.5, len / n); } // «Foto + canción»: las fotos duran lo que la canción
        if (sticker) S.project.ovl.push(mkSong(start, Math.min(len, Math.max(projDur(), 1)), { ...m.meta }));
        select({ k: 'aud', id: a.id });
      }
      changed(); if (quick) bus.emit('fit'); closeSheet(); toast(edit ? 'Fragmento actualizado' : 'Canción añadida');
    }, 'main wide'));
    say(); afterPaint(() => { if (shut) return; measure(); ro.observe(wave); if (ac().state === 'running') play(from); }); // la hoja aparece al momento; la onda, una imagen después
  }, { over: true, back, onClose: () => { shut = true; document.removeEventListener('visibilitychange', away); halt(); clearTimeout(quiet); cancelAnimationFrame(glide); ro.disconnect(); } });
}
