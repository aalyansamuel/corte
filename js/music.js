// Buscador de música estilo Instagram (iTunes, tendencias de Deezer y música libre de Openverse) y selector de fragmento.
import { S, h, icon, touch, changed, select, toast, fmt, fmtS, projDur, mkAudio, mkSong, ac, unlockAudio, clamp, IN_CLAUDE } from './core.js';
import { openSheet, closeSheet, seg, note, toggleRow } from './kit.js';
import { importBlob, getAudioBuffer, computePeaks } from './media.js';

function jsonp(url, ms = 9000) {
  return new Promise((res, rej) => {
    const cb = '__cb' + Math.random().toString(36).slice(2), s = document.createElement('script');
    const t = setTimeout(() => { cleanup(); rej(new Error('Tiempo de espera agotado')); }, ms);
    const cleanup = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    window[cb] = (d) => { cleanup(); res(d); };
    s.onerror = () => { cleanup(); rej(new Error('Sin conexión')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb; document.head.append(s);
  });
}
const big = (u) => (u || '').replace(/\/\d+x\d+bb\./, '/600x600bb.');
const fromItunes = (x) => ({ id: 'it' + x.trackId, src: 'itunes', title: x.trackName, artist: x.artistName, thumb: x.artworkUrl100, art: big(x.artworkUrl100), preview: x.previewUrl, len: 30, explicit: x.trackExplicitness === 'explicit' });
async function itunes(q, limit = 40) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&media=music&limit=${limit}&country=es`;
  let j; try { j = await (await fetch(url)).json(); } catch { j = await jsonp(url); }
  return (j.results || []).filter((x) => x.previewUrl).map(fromItunes);
}
const fromDeezer = (x) => ({ id: 'dz' + x.id, src: 'deezer', title: x.title, artist: x.artist?.name || '', thumb: x.album?.cover_medium, art: x.album?.cover_big || x.album?.cover_medium, preview: x.preview, len: 30, explicit: x.explicit_lyrics });
const deezerChart = async () => (await jsonp('https://api.deezer.com/chart/0/tracks?limit=60&output=jsonp')).data.filter((x) => x.preview).map(fromDeezer);
const deezerSearch = async (q) => (await jsonp(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=40&output=jsonp`)).data.filter((x) => x.preview).map(fromDeezer);
async function openverse(q) {
  const r = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=40&category=music`);
  const j = await r.json();
  return (j.results || []).filter((x) => x.url).map((x) => ({ id: 'ov' + x.id, src: 'openverse', title: x.title || 'Sin título', artist: x.creator || '', thumb: x.thumbnail, art: x.thumbnail, preview: x.url, len: (x.duration || 0) / 1000, license: `${(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim(), attribution: x.attribution, provider: x.source }));
}
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]|feat\..*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// ---------- reproducción de prueba ----------
const pre = new Audio(); pre.preload = 'none'; let playingId = null, onPreChange = null;
function preview(song) {
  unlockAudio();
  if (playingId === song.id) { pre.pause(); playingId = null; onPreChange?.(); return; }
  pre.src = song.preview; pre.currentTime = 0; pre.play().catch(() => toast('No se pudo reproducir la vista previa')); playingId = song.id; onPreChange?.();
}
pre.addEventListener('ended', () => { playingId = null; onPreChange?.(); });
const stopPreview = () => { pre.pause(); playingId = null; };

// ---------- descarga e importación ----------
async function download(song) {
  let s = song;
  if (song.src === 'deezer') { // intenta la versión de iTunes (AAC a mayor calidad)
    try { const c = await itunes(`${song.artist} ${song.title}`, 8); const m = c.find((x) => norm(x.title).startsWith(norm(song.title).slice(0, 12)) && norm(x.artist).includes(norm(song.artist).split(' ')[0])); if (m) s = { ...m, title: song.title }; } catch {}
  }
  const r = await fetch(s.preview); if (!r.ok) throw new Error('HTTP ' + r.status);
  let blob = await r.blob();
  const type = s.src === 'itunes' ? 'audio/mp4' : blob.type && blob.type.startsWith('audio/') ? blob.type : 'audio/mpeg';
  blob = new Blob([blob], { type });
  let artMid = null;
  if (s.art || song.art) { try { const ar = await fetch(s.art || song.art); if (ar.ok) { const ab = await ar.blob(); artMid = (await importBlob(new Blob([ab], { type: ab.type || 'image/jpeg' }), { name: 'Portada', kind: 'image', src: 'art' })).id; } } catch {} }
  const meta = { title: song.title, artist: song.artist, artMid, license: s.license || null, attribution: s.attribution || null, provider: s.src };
  return importBlob(blob, { name: `${song.title} · ${song.artist}`, kind: 'audio', src: s.src, meta });
}

// ---------- hoja del buscador ----------
const OV_TAGS = [['lofi', 'Lo-fi'], ['pop', 'Pop'], ['cinematic', 'Cinemático'], ['acoustic', 'Acústica'], ['electronic', 'Electrónica'], ['hip hop', 'Hip hop'], ['piano', 'Piano'], ['ambient', 'Ambiente'], ['happy', 'Alegre']];
export function openMusic({ startAt = null, quick = false } = {}) {
  let tab = IN_CLAUDE ? 'mine' : 'trend', query = '';
  openSheet('Música', (b) => {
    const inp = h('input', { class: 'inp', type: 'search', placeholder: 'Buscar canciones o artistas', enterkeyhint: 'search', autocomplete: 'off' });
    const form = h('form', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, onsubmit: (e) => { e.preventDefault(); query = inp.value.trim(); if (query) { tab = 'search'; tabs.paint('search'); inp.blur(); load(); } } }, icon('search'), inp);
    const tabs = seg([['trend', 'Tendencias'], ['search', 'Resultados'], ['free', 'Sin copyright'], ['mine', 'Mis archivos']], tab, (v) => { tab = v; load(); });
    const extra = h('div'), list = h('div', { class: 'list' }), foot = note('');
    b.append(form, tabs, extra, list, foot);
    let reqId = 0;
    const render = (songs) => {
      list.innerHTML = '';
      if (!songs.length) { list.append(note(tab === 'search' && !query ? 'Escribe arriba y pulsa buscar.' : 'Sin resultados.')); return; }
      for (const s of songs) {
        const pb = h('button', { class: 'ibtn', 'aria-label': 'Escuchar', onclick: (e) => { e.stopPropagation(); preview(s); } }, icon(playingId === s.id ? 'pause' : 'play'));
        const add = h('button', { class: 'ibtn', style: { background: 'var(--acc)', color: '#000' }, 'aria-label': 'Usar', onclick: async (e) => {
          e.stopPropagation(); stopPreview(); add.disabled = true; toast('Descargando…', 8000);
          try { const m = await download(s); toast('Lista', 900); openFragment(m, { startAt, quick }); }
          catch (err) { console.error(err); toast('No se pudo descargar esta canción'); add.disabled = false; }
        } }, icon('plus'));
        const art = h('div', { class: 'art', style: { backgroundImage: s.thumb ? `url("${s.thumb}")` : '' } }, s.thumb ? null : icon('music'));
        list.append(h('div', { class: 'it' }, art, h('div', { class: 'tx' }, h('b', {}, (s.explicit ? '🅴 ' : '') + s.title), h('span', {}, [s.artist, s.license, s.len ? fmt(s.len) : ''].filter(Boolean).join(' · '))), pb, add));
      }
    };
    onPreChange = () => load(true);
    let cache = {};
    const load = async (rerender) => {
      extra.innerHTML = '';
      foot.textContent = tab === 'free' ? 'Música con licencia Creative Commons (Jamendo, Freesound, Wikimedia…) vía Openverse: canciones completas. Revisa la licencia y menciona al autor si te lo pide.'
        : tab === 'mine' ? '' : 'Fragmentos de 30 s de iTunes y Deezer, para uso personal. Instagram puede silenciar vídeos con música con derechos; para publicar sin riesgo usa «Sin copyright».';
      if (tab === 'free') extra.append(...OV_TAGS.map(([q, n]) => h('button', { class: 'btn sm', style: { margin: '0 6px 8px 0' }, onclick: () => { query = q; cache.free = null; load(); } }, n)));
      if (tab === 'mine') {
        list.innerHTML = '';
        list.append(h('button', { class: 'btn acc', style: { width: '100%', margin: '6px 0 10px' }, onclick: () => pickAudioFile(startAt, quick) }, icon('file'), 'Importar audio de Archivos'));
        const mine = [...S.media.values()].filter((m) => m.kind === 'audio');
        for (const m of mine) list.append(h('div', { class: 'it' }, h('div', { class: 'art' }, icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, fmt(m.dur))), h('button', { class: 'ibtn', style: { background: 'var(--acc)', color: '#000' }, onclick: () => openFragment(m, { startAt, quick }) }, icon('plus'))));
        if (!mine.length) list.append(note('Aquí aparecerán las canciones y audios que uses. También puedes importar MP3, M4A o WAV desde la app Archivos.'));
        return;
      }
      if (IN_CLAUDE) { list.innerHTML = ''; list.append(note('Dentro de Claude no se puede buscar música en internet. Abre la versión instalada de Corte (GitHub Pages) para usar Tendencias, el buscador y la música sin copyright, o importa un audio en «Mis archivos».')); return; }
      const key = tab + ':' + query;
      if (rerender && cache[key]) return render(cache[key]);
      if (cache[key]) return render(cache[key]);
      const my = ++reqId; list.innerHTML = ''; list.append(note('Cargando…'));
      try {
        let songs;
        if (tab === 'trend') songs = await deezerChart().catch(() => itunes('top hits 2026'));
        else if (tab === 'search') songs = query ? await itunes(query).catch(() => deezerSearch(query)) : [];
        else songs = await openverse(query && tab === 'free' && OV_TAGS.some(([q]) => q === query) ? query : query || 'lofi');
        cache[key] = songs; if (my === reqId) render(songs);
      } catch (e) { console.warn(e); if (my === reqId) { list.innerHTML = ''; list.append(note('No hay conexión con el servicio de música. Prueba de nuevo o importa un audio desde Archivos.')); } }
    };
    load();
  }, { full: true, onClose: () => { stopPreview(); onPreChange = null; } });
}
export function pickAudioFile(startAt = null, quick = false) {
  const f = document.getElementById('fAudio'); f.value = '';
  f.onchange = async () => {
    const file = f.files[0]; if (!file) return; toast('Importando audio…', 6000);
    try { const m = await importBlob(file, { name: file.name.replace(/\.[^.]+$/, ''), kind: 'audio' }); toast('Listo', 800); openFragment(m, { startAt, quick }); }
    catch (e) { toast('No se pudo leer ese audio'); }
  };
  f.click();
}

// ---------- selector de fragmento ----------
export async function openFragment(m, { startAt = null, editId = null, quick = false } = {}) {
  const ab = await getAudioBuffer(m); if (!ab) return toast('No se pudo leer el audio');
  if (!m.peaks) computePeaks(m);
  const edit = editId && S.project.aud.find((a) => a.id === editId);
  const total = ab.duration, projLen = projDur();
  let len = edit ? edit.dur : clamp(projLen > 0.5 && !quick ? projLen : 15, 1, total), from = edit ? edit.in : clamp(total > 40 ? total * 0.3 : 0, 0, total - len);
  let sticker = !edit && !!m.meta?.artMid, src = null, raf = 0, t0 = 0;
  const stop = () => { try { src && src.stop(); } catch {} src = null; cancelAnimationFrame(raf); draw(); };
  const cv = h('canvas', { style: { width: '100%', height: '86px', display: 'block', touchAction: 'none', borderRadius: '12px', background: 'var(--s2)' } });
  const info = h('div', { class: 'note', style: { textAlign: 'center' } });
  function draw(ph = -1) {
    const w = cv.clientWidth || 320, hh = 86, d = Math.min(2, devicePixelRatio || 1); cv.width = w * d; cv.height = hh * d;
    const x = cv.getContext('2d'); x.scale(d, d); const pk = m.peaks || [], sx = w / total;
    x.fillStyle = 'rgba(255,214,10,.16)'; x.fillRect(from * sx, 0, len * sx, hh);
    for (let px = 0; px < w; px += 3) { const v = pk[Math.floor((px / sx) * 50)] || 0, t = px / sx, inside = t >= from && t <= from + len; x.fillStyle = inside ? '#ffd60a' : '#5c5c63'; const bh = Math.max(2, v * (hh - 16)); x.fillRect(px, hh / 2 - bh / 2, 2, bh); }
    x.strokeStyle = '#ffd60a'; x.lineWidth = 2; x.strokeRect(from * sx + 1, 1, len * sx - 2, hh - 2);
    if (ph >= 0) { x.fillStyle = '#fff'; x.fillRect(ph * sx, 0, 2, hh); }
    info.textContent = `Desde ${fmt(from)} · ${fmtS(len)} de ${fmt(total)}`;
  }
  const play = () => {
    unlockAudio(); stop(); const c = ac(); src = c.createBufferSource(); src.buffer = ab; src.connect(c.destination);
    t0 = c.currentTime; src.start(t0, from, len);
    const tick = () => { const p = from + (c.currentTime - t0); if (p >= from + len || !src) return stop(); draw(p); raf = requestAnimationFrame(tick); }; tick();
  };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); stop(); drag = { x: e.clientX, from }; });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; const sx = (cv.clientWidth || 320) / total; from = clamp(drag.from + (e.clientX - drag.x) / sx, 0, Math.max(0, total - len)); draw(); });
  cv.addEventListener('pointerup', () => { if (drag) { drag = null; play(); } });
  openSheet('Elige el fragmento', (b) => {
    const art = m.meta?.artMid && S.media.get(m.meta.artMid);
    b.append(h('div', { class: 'it', style: { borderBottom: 0 } }, h('div', { class: 'art', style: { backgroundImage: art ? `url(${art.url})` : '' } }, art ? null : icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, m.meta?.artist || fmt(total)))));
    const lens = [5, 10, 15, 30, 60].filter((v) => v < total - 0.05).map((v) => [v, v + ' s']);
    if (projLen > 0.5 && !quick) lens.unshift([+projLen.toFixed(2), 'Vídeo']);
    lens.push([+total.toFixed(2), 'Entera']);
    b.append(seg(lens, lens.find(([v]) => Math.abs(v - len) < 0.05)?.[0] ?? '', (v) => { len = Math.min(+v, total); from = clamp(from, 0, total - len); draw(); play(); }), cv, info,
      h('div', { style: { display: 'flex', gap: '8px', margin: '10px 0', flexWrap: 'wrap' } },
        h('button', { class: 'btn sm', onclick: () => (src ? stop() : play()) }, icon('play'), 'Escuchar'),
        m.meta?.artMid && !edit ? toggleRow('Sticker de canción', () => sticker, (v) => (sticker = v)) : null),
      note('Arrastra la zona amarilla para elegir qué parte suena, como en Instagram.'),
      h('button', { class: 'btn acc', style: { width: '100%', marginTop: '6px' }, onclick: () => {
        stop(); touch();
        if (edit) { edit.in = from; edit.dur = len; }
        else {
          const start = startAt != null ? startAt : S.project.aud.length ? S.t : 0;
          const a = { ...mkAudio(m, start), in: from, dur: len, fadeOut: Math.min(1.2, len / 6), name: m.meta?.title || m.name };
          S.project.aud.push(a);
          if (sticker) S.project.ovl.push(mkSong(start, Math.min(len, Math.max(projDur(), 1)), { ...m.meta }));
          select({ k: 'aud', id: a.id });
        }
        changed(); closeSheet(); toast(edit ? 'Fragmento actualizado' : 'Canción añadida');
      } }, edit ? 'Guardar fragmento' : 'Usar este fragmento'));
    requestAnimationFrame(() => draw());
  }, { onClose: stop });
}
