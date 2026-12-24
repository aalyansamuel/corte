// Selector de canción, con la misma mecánica que el de Instagram: el marco se queda quieto en el centro y la canción se desliza por
// debajo. Encima, una línea que es la canción entera, con puntos donde más sube; a los lados, cuántos segundos suena y escuchar.
// Tu vídeo se mueve a la vez, arriba. La onda se dibuja una sola vez: al deslizarla o al sonar solo se mueven capas.
import { S, bus, h, icon, touch, changed, select, toast, projDur, mkAudio, mkSong, afterPaint, clamp, lerp, PHOTO } from './core.js';
import { start as sing, stop, timeOf, songTape, unlockAudio, canPlay } from './sound.js';
import { openSheet, closeSheet, strip, toggle, btn } from './kit.js';
import { getAudioBuffer, computePeaks, restSounds } from './media.js';
import { pickSongs, keepSong, useSong, findPart } from './songs.js';
import { follow, unfollow } from './player.js';

const clock = (t) => { const d = Math.round(t * 10), m = Math.floor(d / 600), s = Math.floor((d % 600) / 10); return `${m}:${String(s).padStart(2, '0')},${d % 10}`; };

// energía de la canción en `n` barras, de 0 a 1: se reparte entre lo más suave y lo más fuerte para que se distingan las partes
function levels(pk, n) {
  const out = new Float32Array(n), k = pk.length / n;
  for (let i = 0; i < n; i++) { const a = i * k, b = Math.max(a + 1, a + k); let s = 0, c = 0; for (let j = Math.floor(a); j < b && j < pk.length; j++) { s += pk[j]; c++; } out[i] = c ? s / c : 0; }
  const q = Float32Array.from(out).sort(), lo = q[Math.floor(n * 0.04)] * 0.85, hi = Math.max(q[Math.floor(n * 0.985)], lo + 0.02);
  for (let i = 0; i < n; i++) out[i] = Math.pow(clamp((out[i] - lo) / (hi - lo), 0, 1), 1.25);
  return out;
}
// Dónde sube la canción, de más a menos claro: el estribillo casi siempre empieza en uno de estos sitios
export function hotspots(pk, total, want = 3) {
  const R = 4, n = Math.floor(total * R); if (total < 45 || !pk?.length) return []; // cuatro medidas por segundo
  const lv = levels(pk, n), sum = new Float32Array(n + 1); for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + lv[i];
  const avg = (a, b) => { a = clamp(a, 0, n - 1); b = clamp(b, a + 1, n); return (sum[b] - sum[a]) / (b - a); }, all = [], out = [], gap = Math.max(14, total * 0.14) * R;
  for (let i = 2 * R; i < n - 12 * R; i++) all.push([i, avg(i, i + 12 * R) + 0.8 * Math.max(0, avg(i, i + 2 * R) - avg(i - 4 * R, i))]); // fuerte los 12 s que siguen y más que lo de antes
  for (const [i, v] of all.sort((a, b) => b[1] - a[1])) { if (out.length && v < out[0][1] * 0.55) break; if (out.every(([j]) => Math.abs(j - i) > gap) && out.push([i, v]) >= want) break; }
  return out.map(([i]) => { const c = Math.round((i / R) * 50); let at = c, hi = -1; for (let j = Math.max(3, c - 30); j <= c + 30; j++) { const d = (pk[j + 3] || 0) + (pk[j + 2] || 0) - (pk[j - 2] || 0) - (pk[j - 3] || 0); if (d > hi) { hi = d; at = j; } } return Math.max(0, at / 50 - 0.02); }); // justo antes del golpe más marcado
}
function bars(cv, W, H, dpr, lv, from, step, thick, col) { // barras redondeadas a partir de la número `from`
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d'); x.scale(dpr, dpr); x.fillStyle = col; x.beginPath();
  for (let i = Math.max(0, from), p = (i - from) * step; i < lv.length && p < W; i++, p += step) { const b = Math.max(thick, lv[i] * (H - 18)), y = (H - b) / 2; if (x.roundRect) x.roundRect(p, y, thick, b, thick / 2); else x.rect(p, y, thick, b); }
  x.fill();
}

// Una foto sola, sin tocar todavía su duración: como en Instagram, dura los segundos de canción que elijas
export const loose = (p) => p.main.length === 1 && p.main[0].kind === 'image' && p.main[0].out === PHOTO && !p.ovl.length && !p.aud.length;
// seek: { from, len }, para abrirlo en un trozo concreto. tabs: la cabecera de una muestra. editId: cambia esa canción de la línea de
// tiempo; si `m` es otra distinta, ocupa su sitio
export const sampleOf = (m) => /^(deezer|itunes)$/.test(m?.src || '') && m.dur < 95; // ¿es la muestra de un éxito?
export async function openFragment(m, { startAt = null, editId = null, quick = false, back = null, seek = null, tabs = null } = {}) {
  const pid = S.project?.id, ab = await getAudioBuffer(m); if (!pid || S.project?.id !== pid) return; if (!ab) return toast('No se pudo leer el audio');
  if (!m.peaks) await computePeaks(m); if (S.project?.id !== pid) return; quick ||= !editId && loose(S.project);
  const edit = editId && S.project.aud.find((a) => a.id === editId), swap = edit && edit.mid !== m.id, total = ab.duration, sp = edit?.speed || 1, T = projDur(), MIN = Math.min(0.5, total), t0 = S.t;
  const start = edit ? edit.start : startAt != null ? startAt : S.project.aud.length && S.t < T - 0.5 ? S.t : 0; // la primera canción, desde el principio; las demás, en el cabezal
  const projLen = Math.max(0, T - start) * sp; // lo que falta hasta el final del vídeo, medido en la canción
  const spots = hotspots(m.peaks, total); // si no se dice otra cosa, se abre en la parte que más destaca
  let len = edit ? Math.min(edit.dur * sp, total) : clamp(projLen > 0.5 && !quick ? projLen : 15, Math.min(1, total), total), from = clamp(edit && !swap ? edit.in : spots[0] ?? (total > 40 ? total * 0.3 : 0), 0, total - len);
  if (seek) { len = clamp(seek.len, MIN, total); from = clamp(seek.from, 0, total - len); }
  let sticker = !!seek?.sticker; const half = sampleOf(m);
  const art = m.meta?.artMid && S.media.get(m.meta.artMid), name = m.meta?.title || m.name;
  const alive = S.project.main.length > 1 || S.project.ovl.length > 0 || S.project.main.some((c) => c.kind === 'video' || c.anIn !== 'none' || c.anOut !== 'none'); // ¿hay algo que mover arriba?

  // ---------- piezas ----------
  const el = (c, ...k) => h('div', { class: c }, ...k), cv = h('canvas'), inn = el('fr-in', cv), sc = el('fr-scroll', inn);
  const fill = h('span', { class: 'fr-fill' }), hl = h('i', { class: 'l' }), hr = h('i', { class: 'r' }), box = el('fr-box', fill, hl, hr), dl = el('fr-dim'), dr = el('fr-dim'), wave = el('fr-wave', sc, dl, dr, box);
  const win = h('i', { class: 'win' }), line = el('pk-line', h('s'), win, ...spots.map((t) => h('u', { style: { left: (t / total) * 100 + '%' } })));
  const go = h('button', { class: 'pk-play', 'aria-label': 'Escuchar', onclick: () => tap() }, icon('play')), tA = h('b');
  const sec = h('button', { class: 'pk-sec', 'aria-label': 'Cuánto suena', 'aria-expanded': 'false', onclick: () => ask(!top.classList.contains('ask')) });

  // ---------- medidas ----------
  let w = 0, mw = 0, pps = 1, pad = 0, L = 0, set = 0, cx = -1e9, lv = null, lvAt = 0, dpr = 1, col = '#fff', glide = 0, goal = 0; // pad: hueco antes de la canción; L: borde izquierdo del marco
  const STEP = 6, HW = 72, room = () => total - len > 0.05;
  const shape = () => { box.style.left = L + 'px'; box.style.width = len * pps + 'px'; dl.style.width = Math.max(0, L) + 'px'; dr.style.left = L + len * pps + 'px'; };
  function paintWave(force) { // cubre algo más de dos anchos de pantalla: solo se rehace al acercarse a un borde o al cambiar la escala
    const W = Math.ceil(w * 2.2), sl = from * pps, end = cx + W; if (!force && lvAt === pps && !(sl - w * 0.2 < cx && cx > pad + 1) && !(sl + w * 1.2 > end && end < pad + total * pps)) return;
    if (lvAt !== pps) { lv = levels(m.peaks, Math.max(1, Math.round((total * pps) / STEP))); lvAt = pps; }
    const i0 = Math.max(0, Math.floor((sl - pad - w * 0.6) / STEP)); cx = pad + i0 * STEP; cv.style.width = W + 'px'; cv.style.height = HW + 'px'; cv.style.transform = `translateX(${cx}px)`; bars(cv, W, HW, dpr, lv, i0, STEP, 3.5, col);
  }
  function say() { // segundos, instante y sitio dentro de la canción
    const a = clock(from), n = len < 9.95 ? String(Math.round(len * 10) / 10).replace('.', ',') : String(Math.round(len)); if (tA.textContent !== a) tA.textContent = a; if (sec.textContent !== n) sec.textContent = n;
    const q = Math.max(12, (len / total) * mw); win.style.width = q + 'px'; win.style.transform = `translateX(${clamp((from / total) * mw, 0, Math.max(0, mw - q))}px)`;
  }
  const head = () => { fill.style.transform = `scaleX(${clamp((pos - from) / len, 0, 1)})`; };
  function place(force) { // coloca todo según from, len, L y pps
    pad = L; inn.style.width = Math.ceil(L + total * pps + (w - L - len * pps)) + 'px'; sc.scrollLeft = set = from * pps; shape(); paintWave(force); say(); head();
  }
  const rest = () => { const f = Math.min(w * 0.48, w - 84); return { L: (w - f) / 2, pps: f / len }; };
  function measure() {
    const n = wave.clientWidth; if (!n || n === w) return; w = n; mw = line.clientWidth; dpr = Math.min(3, devicePixelRatio || 1); col = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim(); ({ L, pps } = rest()); place(true);
  }
  // lleva el marco y la canción a su sitio con un movimiento corto
  function settle(f1 = from, done) {
    cancelAnimationFrame(glide); goal = f1; const L0 = L, p0 = pps, f0 = from, a = rest(), t1 = performance.now(), D = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 220;
    const tick = () => { const p = Math.min(1, (performance.now() - t1) / D), e = 1 - Math.pow(1 - p, 3); L = lerp(L0, a.L, e); pps = p < 1 ? p0 * Math.pow(a.pps / p0, e) : a.pps; from = p < 1 ? lerp(f0, f1, e) : f1; place(); if (p < 1) glide = requestAnimationFrame(tick); else { glide = 0; done?.(); } }; tick();
  }

  // ---------- sonido ----------
  // El avance lo mueve el propio navegador con una animación, sin que la página trabaje en cada imagen
  const tape = songTape(ab); let src = null, pos = from, till = 0, anim = null, shut = false;
  const now = () => timeOf(src) ?? pos;
  const face = () => { go.replaceChildren(icon(src ? 'pause' : 'play')); go.setAttribute('aria-label', src ? 'Pausa' : 'Escuchar'); go.toggleAttribute('data-on', !!src); };
  const calm = () => { anim?.cancel(); anim = null; if (alive) unfollow(); head(); face(); };
  function halt() { if (!src) return; const s = src; pos = now(); src = null; stop(s); calm(); }
  function run() { // ya suena: desde aquí hasta el final del trozo, con la imagen a la vez
    anim?.cancel(); const p = (pos = now()), at = (t) => ({ transform: `scaleX(${clamp((t - from) / len, 0, 1)})` });
    anim = fill.animate([at(p), at(till)], { duration: Math.max(1, (till - p) * 1000), fill: 'both', easing: 'linear' }); if (alive) follow(start + Math.max(0, p - from) / sp);
  }
  function play(t) { // desde cualquier punto del trozo; al llegar al final, vuelve a empezar
    if (shut) return; unlockAudio(); halt(); pos = clamp(t, from, Math.max(from, from + len - 0.05)); till = from + len;
    src = sing(tape, pos, till, { onstart: run, onend: () => { src = null; anim?.cancel(); anim = null; play(from); }, onstop: () => { pos = clamp(pos, from, from + len); src = null; calm(); }, onfail: () => { src = null; calm(); } }); face(); head();
  }
  const tap = () => (src ? halt() : play(pos >= from - 0.01 && pos < from + len - 0.1 ? pos : from));

  // ---------- moverse por la canción ----------
  const still = () => { sc.style.overflowX = 'hidden'; void sc.offsetWidth; sc.style.overflowX = ''; }; // detiene la inercia del último deslizamiento
  let quiet = 0, down = false, h0 = null, dragged = 0;
  const steady = (finish) => { if (finish) still(); if (!glide) return; cancelAnimationFrame(glide); glide = 0; from = clamp(finish ? goal : from, 0, total - len); ({ L, pps } = rest()); place(); }; // si se toca a mitad de un movimiento, se queda ahí (o termina de golpe)
  const later = () => { clearTimeout(quiet); quiet = setTimeout(() => { if (down) return later(); play(from); }, 130); }; // al soltar, suena lo elegido
  sc.addEventListener('scroll', () => {
    if (glide || h0 || Math.abs(sc.scrollLeft - set) < 1.5) return; // lo ha movido la propia app
    set = NaN; halt(); from = clamp(sc.scrollLeft / pps, 0, total - len); pos = from; paintWave(); say(); head(); later();
  }, { passive: true });
  for (const [ev, v] of [['touchstart', true], ['touchend', false], ['touchcancel', false]]) sc.addEventListener(ev, () => { down = v; if (v) steady(); }, { passive: true });
  const timeAt = (x) => clamp((x - wave.getBoundingClientRect().left - pad + sc.scrollLeft) / pps, 0, total);
  const visit = (t) => { if (t >= from && t <= from + len) return play(t); halt(); const f = clamp(t, 0, total - len); pos = f; settle(f, () => play(f)); }; // dentro del marco, suena desde ahí; fuera, esa parte viene al marco
  sc.addEventListener('click', (e) => { if (performance.now() - dragged > 60) visit(timeAt(e.clientX)); });
  const track = (node, begin, move, end) => { // arrastre que no compite con el desplazamiento
    node.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); e.stopPropagation(); node.setPointerCapture(e.pointerId); const g = begin(e); if (!g) return; const mv = (q) => move(g, q), up = () => { dragged = performance.now(); node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); end(g); }; node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up); });
  };
  sc.addEventListener('pointerdown', (e) => { // con ratón también se arrastra la onda
    if (e.pointerType !== 'mouse' || e.button) return; const x0 = e.clientX, s0 = sc.scrollLeft; down = true; const mv = (q) => { if (Math.abs(q.clientX - x0) > 3) dragged = 1e12; sc.scrollLeft = s0 - (q.clientX - x0); }, up = () => { down = false; if (dragged === 1e12) dragged = performance.now(); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); }; addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
  sc.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); sc.scrollLeft += e.deltaY; } }, { passive: false });
  // los lados del marco, al pedir otra duración: más o menos segundos, con imán en el final del vídeo
  const grip = (node, left) => track(node, (e) => { steady(true); halt(); h0 = { x: e.clientX, from, len, L }; return h0; }, (g, e) => {
    const d = (e.clientX - g.x) / pps; if (left) { from = clamp(g.from + d, 0, g.from + g.len - MIN); len = g.from + g.len - from; } else len = clamp(g.len + d, MIN, total - g.from);
    if (projLen > MIN && Math.abs(len - projLen) * pps < 7 && projLen <= (left ? g.from + g.len : total - g.from)) { len = projLen; if (left) from = g.from + g.len - len; }
    L = g.L + (from - g.from) * pps; pos = from; shape(); say(); head(); secs.paint(mark());
  }, () => { h0 = null; pad = L; settle(from, () => play(from)); });
  grip(hl, true); grip(hr, false);
  // la canción entera: tocar salta a esa parte (o al punto que haya cerca); arrastrar la recorre
  const spotAt = (t, px) => spots.find((s) => s <= total - len && Math.abs(((s - t) / total) * mw) < px);
  track(line, (e) => {
    steady(true); halt(); const x = e.clientX - line.getBoundingClientRect().left, t = clamp((x / mw) * total, 0, total), dot = spotAt(t, 13); if (!room()) { pos = clamp(t, from, from + len); return { stay: true }; }
    const inside = t >= from && t <= from + len; if (!inside) from = dot ?? clamp(t, 0, total - len); pos = from; place(); return { x: e.clientX, from, dot: inside ? dot : null }; // si se coge por el propio trozo, no da un salto
  }, (g, e) => { if (g.stay) return; g.moved ||= Math.abs(e.clientX - g.x) > 3; if (!g.moved) return; from = clamp(g.from + ((e.clientX - g.x) / mw) * total, 0, total - len); pos = from; place(); }, (g) => { const dot = g.moved ? spotAt(from, 7) : g.dot; if (dot != null && dot !== from) settle((pos = dot), () => play(dot)); else play(pos); });
  const nudge = (d) => h('button', { class: 'ibtn mut' + (d > 0 ? ' fwd' : ''), 'aria-label': d < 0 ? 'Empezar un poco antes' : 'Empezar un poco después', onclick: () => { steady(true); from = clamp(from + d, 0, total - len); place(); play(from); } }, icon('back'));

  // ---------- cuántos segundos ----------
  const list = [5, 10, 15, 20, 30, 45, 60, 90].filter((v) => v < total - 0.05).map((v) => [v, v + ' s']);
  if (projLen > 0.5 && projLen < total - 0.05 && !quick) list.unshift([+(projLen + 1e-4).toFixed(4), 'Vídeo']); // esa pizca evita que se marquen dos si coincide con otra
  list.push([+total.toFixed(2), half ? Math.round(total) + ' s' : 'Entera']);
  const mark = () => list.find(([v]) => Math.abs(v - len) < 0.05)?.[0] ?? '', secs = strip(list, mark(), (v) => { ask(false); steady(true); halt(); len = +v > total - 0.02 ? total : +v; const f = clamp(from, 0, total - len); pos = f; settle(f, () => play(f)); });
  const top = el('pk-top', el('pk-song', h('span', { class: 'pk-cov' }, art ? h('img', { src: art.url, alt: '' }) : icon('music')), h('b', {}, name), h('span', {}, m.meta?.artist || '')), el('pk-secs', secs));
  const ask = (on) => { top.classList.toggle('ask', on); wave.classList.toggle('ask', on); sec.setAttribute('aria-expanded', on); if (on) secs.paint(mark()); }; // con las duraciones salen también los tiradores; si no, deslizar desde cualquier sitio mueve la canción

  // ---------- si la tienes en un archivo ----------
  // Se guarda en «Mi música», se busca el mismo trozo dentro de ella y se sigue desde ahí, ya con toda la canción para elegir
  const mine = btn('Tengo el archivo', async () => {
    halt(); unlockAudio(); const [file] = await pickSongs(false); if (!file || shut) return; const tell = (t) => mine.replaceChildren(h('i', { class: 'spin' }), t); mine.disabled = true; tell('Abriendo…');
    try {
      const pic = art?.blob, song = await keepSong(file, { title: name, artist: m.meta?.artist || '', art: pic }), full = await useSong(song); if (shut) return;
      tell('Buscando este trozo…'); const at = await findPart(m, full); if (shut || S.project?.id !== pid) return;
      await openFragment(full, { startAt, editId, quick, back, seek: { from: (at ?? 0) + from, len, sticker } }); toast(at == null ? 'Ya la tienes entera. No reconozco este trozo en tu archivo: elige la parte que quieras' : 'Ya la tienes entera, en el mismo trozo', 3200);
    } catch (e) { console.warn(e); if (!shut) { mine.disabled = false; mine.replaceChildren('Tengo el archivo'); toast(e.message === 'larga' ? 'Las grabaciones de más de 20 minutos no caben: recórtala antes' : 'No se pudo leer ese archivo', 4000); } }
  });

  function use() {
    halt(); if (S.project?.id !== pid) return closeSheet(); steady(true); touch(); m._ab ||= ab; m._abP ||= Promise.resolve(ab);
    const cur = edit && S.project.aud.find((a) => a.id === editId);
    if (cur) {
      cur.in = from; cur.dur = len / sp; if (cur.mid !== m.id) { // otra canción en su sitio; si tenía sticker, dice la nueva
        const was = S.media.get(cur.mid)?.meta; for (const o of S.project.ovl) if (o.type === 'song' && o.title === was?.title) Object.assign(o, { title: name, artist: m.meta?.artist || '', artMid: m.meta?.artMid || null });
        cur.mid = m.id; cur.name = name; cur.src = m.src; }
    }
    else {
      const a = { ...mkAudio(m, start), in: from, dur: len, name }; S.project.aud.push(a);
      if (quick) { const n = S.project.main.length; for (const c of S.project.main) if (c.kind === 'image') c.out = Math.max(0.5, len / n); } // «Foto + canción»: las fotos duran lo que la canción
      if (sticker) S.project.ovl.push(mkSong(start, Math.min(len, Math.max(projDur(), 1)), { ...m.meta }));
      select({ k: 'aud', id: a.id });
    }
    changed(); if (quick) bus.emit('fit'); closeSheet(); toast(swap ? 'Canción cambiada' : edit ? 'Canción actualizada' : 'Canción añadida');
  }

  wave.st = () => ({ from, len, total, pos: now(), on: !!src, pps, spots }); // para las pruebas
  const ro = new ResizeObserver(measure), away = () => document.hidden && halt(); document.addEventListener('visibilitychange', away);
  openSheet(tabs || 'Elige la parte', (b) => {
    const more = [(m.meta?.online || m.meta?.artMid) && !edit ? toggle('Añadir sticker', () => sticker, (v) => (sticker = v), { undo: false }) : null, half ? mine : null].filter(Boolean);
    b.append(top, el('pk-row', sec, line, go), wave, el('pk-time', nudge(-0.1), tA, nudge(0.1)), more.length ? el('pk-more', ...more) : '');
    say(); afterPaint(() => { if (shut) return; measure(); ro.observe(wave); if (canPlay()) play(from); }); // la hoja aparece al momento; la onda, una imagen después
  }, { dock: true, back, tap, done: { label: 'Listo', run: use }, onClose: () => { shut = true; document.removeEventListener('visibilitychange', away); halt(); if (alive) unfollow(t0); clearTimeout(quiet); cancelAnimationFrame(glide); ro.disconnect(); setTimeout(restSounds, 1500); } });
}
