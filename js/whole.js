// Los éxitos, enteros y sin descargar nada. La canción completa solo la pueden dar las apps con licencia: Deezer enseña una muestra de
// 30 s, pensada para escuchar. Edits, el editor gratuito de Instagram, sí la tiene, con el mismo selector que Instagram, y guarda el
// vídeo con ella (hasta 60 s de canción). Así que Corte recuerda cuál has elegido, saca el vídeo sin ella y, al exportar, te lleva allí.
import { S, bus, h, icon, touch, changed, select, toast, fmt, projDur } from './core.js';
import { openSheet, closeSheet, seg, btn, btns, label } from './kit.js';
import { openFragment, loose } from './fragment.js';

export const MAX = 60; // segundos de canción que Edits deja dentro del vídeo descargado
const EDITS = /Android/.test(navigator.userAgent) ? 'https://play.google.com/store/apps/details?id=com.instagram.basel' : 'https://apps.apple.com/app/id6738967378';
export const sampleOf = (m) => /^(deezer|itunes)$/.test(m?.src || '') && m.dur < 95; // ¿es una muestra de una canción?
const tidy = (s) => ({ title: s.title, artist: s.artist || '', thumb: /^https:/.test(s.thumb || '') ? s.thumb : '', full: s.full || 0 }); // lo que se guarda en el proyecto
const cover = (s) => h('span', { class: 'pk-cov' }, icon('music'), s.thumb && h('img', { src: s.thumb, alt: '', onerror: (e) => e.target.remove() }));

// la cabecera de un éxito: la canción entera o la muestra que da Deezer
export function tabs(song, cur, go) {
  const long = innerWidth >= 390, g = seg([['all', song.full && long ? `Entera · ${fmt(song.full)}` : 'Entera'], ['cut', long ? 'Muestra · 30 s' : 'Muestra']], cur, (v) => v !== cur && go(g)); return g;
}
export const steps = (...list) => h('ol', { class: 'steps' }, ...list.map((t) => h('li', {}, t)));
// copia el nombre para pegarlo en el buscador de Edits; si el navegador no deja, no pasa nada: se puede escribir
export async function toEdits(song) {
  const q = [song.title, song.artist].filter(Boolean).join(' '), p = navigator.clipboard?.writeText(q); window.open(EDITS, '_blank', 'noopener');
  try { await p; toast(`Copiado: «${q}». Pégalo en Audio, dentro de Edits`, 4500); } catch { toast(`En Edits, toca Audio y busca «${q}»`, 4500); }
}

// back: vuelve a la lista. sample: pasa a la muestra. editId: la canción ya estaba en la línea de tiempo como muestra y se cambia por esta.
// kept: la abre quien ya la tiene elegida, para ver los pasos o quitarla
export function openWhole(song, { quick = false, back = null, sample = null, editId = null, kept = false } = {}) {
  const p = S.project; if (!p) return; let shut = false;
  const still = !kept && (quick || p.main.length === 1) && p.main.length > 0 && p.main.every((c) => c.kind === 'image') && !p.ovl.some((o) => o.kind === 'video'); // solo una foto: el vídeo dura lo que tú digas
  let secs = still ? (quick || loose(p) ? 15 : Math.round(projDur())) : 0; const opts = [5, 10, 15, 30, 60]; if (still && !opts.includes(secs)) opts.unshift(secs);
  const head = sample ? tabs(song, 'all', async (g) => { const b = g.lastChild; b.replaceChildren(h('i', { class: 'spin' })); try { await sample(() => !shut); } catch (e) { console.warn(e); if (shut) return; b.replaceChildren('Muestra'); g.paint('all'); toast('No se pudo descargar la muestra'); } }) : 'Canción entera';
  openSheet(head, (b, f) => {
    b.append(h('div', { class: 'wh' }, cover(song), h('div', { class: 'tx' }, h('b', {}, song.title), h('span', {}, [song.artist, song.full && fmt(song.full)].filter(Boolean).join(' · ')))),
      still ? label('Cuánto dura el vídeo') : '', still ? seg(opts.map((v) => [v, v + ' s']), secs, (v) => (secs = +v)) : '',
      steps('Exporta el vídeo aquí, sin la canción', 'Ábrelo en Edits, la app gratis de Instagram', 'En Audio, búscala y desliza hasta tu parte'));
    if (kept) f.append(btns(btn('Quitar', () => { touch(); delete p.song; changed(); closeSheet(); }, 'grow'), btn('Abrir Edits', () => toEdits(song), 'grow')));
    else f.append(btn('Usar la canción entera', () => {
      touch(); p.aud = p.aud.filter((a) => a.id !== editId && !sampleOf(S.media.get(a.mid))); if (S.sel) select(S.sel); p.song = tidy(song); // las muestras se van: si no, en Edits sonarían las dos
      if (still) { const n = p.main.length; for (const c of p.main) c.out = Math.max(0.5, secs / n); } changed(); if (still) bus.emit('fit'); closeSheet(); toast('Lista para el final: al exportar te digo cómo ponerla', 3600);
    }, 'main wide'));
  }, { dock: true, back, onClose: () => { shut = true; } });
}
// «Fragmento» de una muestra que ya está en la línea de tiempo: también se puede cambiar por la canción entera
export function editSample(m, editId) {
  const art = m.meta?.artMid && S.media.get(m.meta.artMid), song = { title: m.meta?.title || m.name, artist: m.meta?.artist || '', thumb: m.meta?.thumb || art?.url || '', full: m.meta?.full || 0 };
  const cut = () => openFragment(m, { editId, tabs: tabs(song, 'cut', all) }), all = () => openWhole(song, { editId, sample: cut }); return cut();
}
// las muestras que hay en el montaje, por canción
export function samples() {
  const by = new Map(); for (const a of S.project?.aud || []) { const m = S.media.get(a.mid); if (sampleOf(m)) by.set(m.id, m); } return [...by.values()];
}
export function swapSamples() { // todas fuera; la primera pasa a ser la canción entera
  const p = S.project, l = samples(), m = l[0]; if (!m) return; const ids = new Set(l.map((x) => x.id)); touch();
  p.song = tidy({ ...m.meta, title: m.meta?.title || m.name }); p.aud = p.aud.filter((a) => !ids.has(a.mid)); if (S.sel) select(S.sel); changed();
}
