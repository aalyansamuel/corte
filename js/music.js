// Buscador de música estilo Instagram (Deezer, iTunes y música libre de Openverse) y selector de fragmento.
import { S, bus, h, icon, touch, changed, select, toast, fmt, fmtS, projDur, mkAudio, mkSong, ac, unlockAudio, clamp, sleep, IN_CLAUDE } from './core.js';
import { openSheet, closeSheet, seg, note, toggleRow } from './kit.js';
import { importBlob, getAudioBuffer, computePeaks } from './media.js';

// ---------- servicios ----------
// En iPhone, Apple responde a las búsquedas de iTunes con un enlace a la app Música en vez de con datos:
// ahí no se le pregunta (antes cada búsqueda esperaba a que fallara dos veces antes de pasar a Deezer).
const HAS_ITUNES = !/iPhone|iPod/.test(navigator.userAgent);
const PAGE = 25;
function jsonp(url, ms = 7000) {
  return new Promise((res, rej) => {
    const cb = '__cb' + Math.random().toString(36).slice(2), s = document.createElement('script');
    const end = (fn, v) => { clearTimeout(t); window[cb] = () => {}; setTimeout(() => delete window[cb], 20000); s.remove(); fn(v); };
    const t = setTimeout(() => end(rej, new Error('Tiempo de espera agotado')), ms);
    window[cb] = (d) => end(res, d); s.onerror = () => end(rej, new Error('Sin conexión')); s.async = true;
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb; document.head.append(s);
  });
}
const cleanT = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const norm = (s) => cleanT((s || '').replace(/\(.*?\)|\[.*?\]|\s(feat|ft)\..*$/gi, ''));
const keyOf = (s) => norm(s.title) + '|' + norm(s.artist).split(' ')[0];

const fromItunes = (x) => ({ id: 'it' + x.trackId, src: 'itunes', title: x.trackName, artist: x.artistName, thumb: x.artworkUrl100, art: (x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.'), preview: x.previewUrl, len: 30, explicit: x.trackExplicitness === 'explicit' });
async function itunes(q, limit = 25) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { const j = await (await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&media=music&limit=${limit}&country=es`, { signal: c.signal })).json(); return (j.results || []).filter((x) => x.previewUrl).map(fromItunes); }
  finally { clearTimeout(t); }
}
const fromDeezer = (x) => ({ id: 'dz' + x.id, src: 'deezer', title: x.title, artist: x.artist?.name || '', thumb: x.album?.cover_medium || x.album?.cover_small, art: x.album?.cover_big || x.album?.cover_medium, preview: x.preview, len: 30, explicit: x.explicit_lyrics });
async function deezer(path) {
  const j = await jsonp('https://api.deezer.com/' + path); if (j.error || !j.data) throw new Error(j.error?.message || 'Deezer no responde');
  return { songs: j.data.filter((x) => x.preview).map(fromDeezer), more: !!j.next || j.data.length >= PAGE };
}
const deezerSearch = (q, from = 0) => deezer(`search?q=${encodeURIComponent(q)}&limit=${PAGE}&index=${from}`);
const deezerChart = () => deezer('chart/0/tracks?limit=50').then((r) => ({ ...r, more: false }));
async function openverse(q, page = 1) { // sin cuenta, Openverse da como máximo 20 por página
  const r = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=20&page=${page}&category=music`);
  if (r.status === 429) throw new Error('Demasiadas búsquedas seguidas: espera un minuto.'); if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), list = j.results || [];
  return { more: list.length >= 20 && page < 12, songs: list.filter((x) => x.url).map((x) => ({ id: 'ov' + x.id, src: 'openverse', title: x.title || 'Sin título', artist: x.creator || '', thumb: x.thumbnail, art: x.thumbnail, preview: x.url, len: (x.duration || 0) / 1000, license: `${(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim(), attribution: x.attribution, provider: x.source })) };
}

// ---------- memoria: lo ya visto aparece al instante ----------
const seen = new Map();     // canciones conocidas, para sugerir mientras escribes
const results = new Map();  // «pestaña:búsqueda» -> { songs, more, n, at }
const FRESH = 9 * 60e3;     // las direcciones de escucha de Deezer caducan a los ~15 min
function learn(songs) { for (const s of songs) if (s.src !== 'openverse' && !seen.has(s.id)) { s._k ||= cleanT(s.title + ' ' + s.artist); seen.set(s.id, s); if (seen.size > 1500) seen.delete(seen.keys().next().value); } }
function guess(q) {
  const w = cleanT(q).split(' ').filter(Boolean); if (!w.length) return []; const out = [], dup = new Set();
  for (const s of seen.values()) { if (!w.every((x) => s._k.includes(x))) continue; const k = keyOf(s); if (dup.has(k)) continue; dup.add(k); out.push(s); if (out.length >= 12) break; }
  return out;
}
const remember = (key, r) => { results.set(key, { ...r, at: Date.now() }); if (results.size > 60) results.delete(results.keys().next().value); learn(r.songs); };
const TREND = 'corte-tendencias';
try { const t = JSON.parse(localStorage.getItem(TREND) || 'null'); if (t && t.songs?.length) { results.set('trend:', { songs: t.songs, more: false, at: t.at }); learn(t.songs); } } catch {}
let trendP = null;
const loadTrend = () => (trendP ||= deezerChart().catch((e) => { if (HAS_ITUNES) return itunes('top hits', 40).then((songs) => ({ songs, more: false })); throw e; })
  .then((r) => { remember('trend:', r); try { localStorage.setItem(TREND, JSON.stringify({ at: Date.now(), songs: r.songs.map(({ _k, hq, ...s }) => s) })); } catch {} return r; }).finally(() => (trendP = null)));
// se llama al abrir un proyecto: cuando toques «Música» ya está todo listo
let warmed = false;
export function prefetchMusic() {
  if (IN_CLAUDE || navigator.onLine === false) return;
  if (!warmed) { warmed = true; for (const u of ['https://api.deezer.com', 'https://cdnt-preview.dzcdn.net', 'https://cdn-images.dzcdn.net', ...(HAS_ITUNES ? ['https://itunes.apple.com', 'https://audio-ssl.itunes.apple.com'] : [])]) document.head.append(h('link', { rel: 'preconnect', href: u })); }
  const c = results.get('trend:'); if (!c || Date.now() - c.at > FRESH) loadTrend().catch(() => {});
}

// une las dos fuentes sin mover lo que ya se está viendo; guarda la versión de iTunes (mejor calidad) de cada canción
function merge(base, extra) {
  const by = new Map(base.map((s) => [keyOf(s), s])), add = [];
  for (const s of extra) { const m = by.get(keyOf(s)); if (!m) { by.set(keyOf(s), s); add.push(s); } else if (s.src === 'itunes' && m.src === 'deezer') m.hq = s; }
  return [...base, ...add];
}

// ---------- descarga ----------
const expired = (u) => { const m = /exp=(\d+)/.exec(u || ''); return m && +m[1] * 1000 < Date.now() + 20e3; };
async function freshUrl(s) { // renueva la dirección de Deezer si ha caducado
  if (s.src === 'deezer' && expired(s.preview)) { const j = await jsonp('https://api.deezer.com/track/' + s.id.slice(2)); if (j.preview) s.preview = j.preview; }
  return s.preview;
}
async function best(song) { // en ordenador y iPad, la versión de iTunes (AAC 256 kbps) si aparece rápido
  if (song.src !== 'deezer' || !HAS_ITUNES || song.hq) return song.hq || song;
  const find = itunes(`${song.artist} ${song.title}`, 8).then((l) => (song.hq = l.find((x) => keyOf(x) === keyOf(song)) || null)).catch(() => null);
  return (await Promise.race([find, sleep(900)])) || song;
}
const audioP = new Map(); // canción -> descarga en curso o hecha
function grab(song) {
  if (!audioP.has(song.id)) {
    const job = { pct: 0, on: null };
    job.p = (async () => {
      let s = await best(song), r = await fetch(await freshUrl(s)).catch(() => null);
      if ((!r || !r.ok) && s !== song) { s = song; r = await fetch(await freshUrl(s)); }
      if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : 'sin conexión'));
      const total = +r.headers.get('content-length') || 0, type = s.src === 'itunes' ? 'audio/mp4' : /^audio\//.test(r.headers.get('content-type') || '') ? r.headers.get('content-type') : 'audio/mpeg';
      if (!r.body || !total) return { s, blob: new Blob([await r.blob()], { type }) };
      const rd = r.body.getReader(), parts = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; job.pct = n / total; job.on?.(job.pct); }
      return { s, blob: new Blob(parts, { type }) };
    })();
    job.p.catch(() => audioP.delete(song.id)); audioP.set(song.id, job); if (audioP.size > 8) audioP.delete(audioP.keys().next().value);
  }
  return audioP.get(song.id);
}
const used = new Map(); // canción ya importada en esta sesión -> medio
async function download(song, onPct) {
  const old = used.get(song.id); if (old && S.media.has(old)) return S.media.get(old);
  const job = grab(song); job.on = onPct; if (job.pct) onPct?.(job.pct);
  // audio y portada a la vez; si la portada tarda, no se espera por ella
  const cover = (u) => fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => b && importBlob(new Blob([b], { type: b.type || 'image/jpeg' }), { name: 'Portada', kind: 'image', src: 'art' })).catch(() => null);
  const art = song.art ? Promise.race([cover(song.hq?.art || song.art), sleep(2500)]) : null;
  const { s, blob } = await job.p, img = await art;
  const meta = { title: song.title, artist: song.artist, artMid: img?.id || null, license: s.license || null, attribution: s.attribution || null, provider: s.src, online: true };
  const m = await importBlob(blob, { name: `${song.title} · ${song.artist}`, kind: 'audio', src: s.src, meta }); used.set(song.id, m.id); audioP.delete(song.id); return m;
}

// ---------- escucha previa ----------
const pre = new Audio(); pre.preload = 'none'; let playing = null, onPlay = null, warmT = 0;
async function preview(song) {
  unlockAudio(); clearTimeout(warmT);
  if (playing === song.id) { stopPreview(); return; }
  playing = song.id; onPlay?.();
  if (expired(song.preview)) await freshUrl(song).catch(() => {}); if (playing !== song.id) return;
  pre.src = song.preview; pre.play().catch((e) => { if (e.name === 'AbortError' || playing !== song.id) return; playing = null; onPlay?.(); toast('No se pudo reproducir la vista previa'); });
  if (song.len <= 60) warmT = setTimeout(() => playing === song.id && grab(song), 2000); // si te quedas escuchándola, se va descargando
}
pre.addEventListener('ended', () => { playing = null; onPlay?.(); });
function stopPreview() { clearTimeout(warmT); pre.pause(); playing = null; onPlay?.(); }

// ---------- hoja del buscador ----------
const OV_TAGS = [['lofi', 'Lo-fi'], ['pop', 'Pop'], ['cinematic', 'Cinemático'], ['acoustic', 'Acústica'], ['electronic', 'Electrónica'], ['hip hop', 'Hip hop'], ['piano', 'Piano'], ['ambient', 'Ambiente'], ['happy', 'Alegre']];
export function openMusic({ startAt = null, quick = false } = {}) {
  let tab = IN_CLAUDE ? 'mine' : 'trend', query = '', freeQ = 'lofi', off = null, gone = false;
  openSheet('Música', (b) => {
    const inp = h('input', { class: 'inp', type: 'search', placeholder: 'Buscar canciones o artistas', enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false' });
    const form = h('form', { style: { display: 'flex', gap: '8px', alignItems: 'center' }, onsubmit: (e) => { e.preventDefault(); inp.blur(); typed(true); } }, icon('search'), inp);
    const tabs = seg([['trend', 'Tendencias'], ['search', 'Resultados'], ['free', 'Sin copyright'], ['mine', 'Mis archivos']], tab, (v) => { tab = v; if (v === 'search' && !query && inp.value.trim()) query = inp.value.trim(); show(); });
    const extra = h('div'), list = h('div', { class: 'list' }), end = h('div', { style: { height: '1px' } }), foot = note('');
    b.append(form, tabs, extra, list, end, foot);

    // filas: se crean una vez y se reutilizan, así la lista no parpadea al llegar más resultados
    const rows = new Map(); let shown = [], filling = false;
    const row = (s) => {
      let r = rows.get(s.id); if (r) { r._s = s; return r; }
      const art = s.thumb ? h('img', { class: 'art', src: s.thumb, loading: 'lazy', decoding: 'async', width: 48, height: 48, alt: '', onerror: (e) => e.target.replaceWith(h('div', { class: 'art' }, icon('music'))) }) : h('div', { class: 'art' }, icon('music'));
      r = h('div', { class: 'it song' }, art, h('div', { class: 'tx' }, h('b', {}, (s.explicit ? '🅴 ' : '') + s.title), h('span', {}, [s.artist, s.license, s.len ? fmt(s.len) : ''].filter(Boolean).join(' · '))),
        h('button', { class: 'ibtn', 'aria-label': 'Escuchar' }, icon(playing === s.id ? 'pause' : 'play')), h('button', { class: 'ibtn use', 'aria-label': 'Usar' }, icon('plus')));
      r._s = s; r.children[2]._on = playing === s.id; rows.set(s.id, r); return r;
    };
    const say = (t) => { shown = []; list.replaceChildren(note(t)); };
    const render = (songs) => { if (songs.length === shown.length && songs.every((s, i) => s === shown[i])) { shown = songs; return; } shown = songs;
      // primero lo que cabe en pantalla; el resto, justo después
      const first = songs.slice(0, 12), rest = songs.slice(12); filling = true; list.replaceChildren(...first.map(row));
      setTimeout(() => { if (shown !== songs) return; list.append(...rest.map(row)); filling = false; more.unobserve(end); more.observe(end); }, 40);
    };
    const append = (songs, all) => { shown = all; list.append(...songs.map(row)); };
    onPlay = () => { for (const [id, r] of rows) { const on = id === playing, bt = r.children[2]; if (bt._on !== on) { bt._on = on; bt.replaceChildren(icon(on ? 'pause' : 'play')); } } };
    list.addEventListener('pointerdown', (e) => { const r = e.target.closest('.use')?.parentNode; if (r?._s && r._s.len <= 60) grab(r._s); }); // la descarga empieza al tocar, antes de soltar
    list.addEventListener('click', async (e) => {
      const r = e.target.closest('.song'); if (!r) return; const s = r._s, use = e.target.closest('.use');
      if (!use) return preview(s);
      if (use.disabled) return; stopPreview(); use.disabled = true; use.replaceChildren(h('i', { class: 'spin' }));
      try { const m = await download(s, (p) => { if (s.len > 60) toast(`Descargando… ${Math.round(p * 100)} %`, 4000); }); if (gone) return; toast('Lista', 700); openFragment(m, { startAt, quick }); }
      catch (err) { console.error(err); toast('No se pudo descargar esta canción'); }
      use.disabled = false; use.replaceChildren(icon('plus'));
    });

    // carga: enseña primero lo que ya se sabe y completa según responde cada servicio
    let req = 0, loadingMore = false; const cur = () => (tab === 'search' ? 'search:' + cleanT(query) : tab === 'free' ? 'free:' + cleanT(freeQ) : 'trend:');
    const fail = (e) => say(/Demasiadas/.test(e?.message) ? e.message : navigator.onLine === false ? 'Sin conexión. Puedes importar un audio en «Mis archivos».' : 'El servicio de música no responde. Prueba de nuevo o importa un audio desde «Mis archivos».');
    const show = async (enter = false) => {
      const my = ++req, ok = () => my === req; loadingMore = false; tabs.paint(tab); extra.replaceChildren();
      foot.textContent = tab === 'free' ? 'Música con licencia Creative Commons (Jamendo, Freesound, Wikimedia…) vía Openverse: canciones completas. Revisa la licencia y menciona al autor si te lo pide.'
        : tab === 'mine' ? '' : `Fragmentos de 30 s de Deezer${HAS_ITUNES ? ' e iTunes' : ''}, para uso personal. Instagram puede silenciar vídeos con música con derechos; para publicar sin riesgo usa «Sin copyright».`;
      if (tab === 'mine') return mine();
      if (IN_CLAUDE) return say('Dentro de Claude no se puede buscar música en internet. Abre la versión instalada de Corte (GitHub Pages) para usar Tendencias, el buscador y la música sin copyright, o importa un audio en «Mis archivos».');
      if (tab === 'free') extra.append(...OV_TAGS.map(([q, n]) => h('button', { class: 'btn sm' + (q === freeQ ? ' acc' : ''), style: { margin: '0 6px 8px 0' }, onclick: () => { freeQ = q; show(); } }, n)));
      const key = cur(), hit = results.get(key), good = hit && Date.now() - hit.at < FRESH;
      const wantIt = tab === 'search' && HAS_ITUNES && !hit?.it; if (hit) render(hit.songs); if (good && !wantIt) return;
      if (tab === 'trend') { if (!hit) say('Cargando…'); try { const r = await loadTrend(); if (ok()) render(r.songs); } catch (e) { if (ok() && !hit) fail(e); } return; }
      if (tab === 'free') { if (!hit) say('Cargando…'); try { const r = await openverse(freeQ); remember(key, { ...r, n: 1 }); if (ok()) render(r.songs); } catch (e) { if (ok()) fail(e); } return; }
      if (!query) return say('Escribe arriba el nombre de una canción o de un artista.');
      const q = query; let got = good ? hit : null, left = 0, err = null;
      if (!hit) { const g = guess(q); if (g.length) render(g); else if (!shown.length || !list.querySelector('.song')) say('Buscando…'); }
      const take = (r) => { got = got ? { songs: merge(got.songs, r.songs), more: got.more || r.more, n: got.n || r.n, it: got.it || r.it } : r; remember(key, got); if (ok()) got.songs.length ? render(got.songs) : say('Sin resultados.'); };
      const ask = (p) => { left++; p.then(take).catch((e) => (err = e)).finally(() => { if (!--left && !got && ok()) fail(err); }); };
      if (!good) ask(deezerSearch(q).then((r) => ({ ...r, n: PAGE })));
      if (wantIt) { const it = () => itunes(q).then((songs) => ({ songs, more: false, it: true })); if (enter) ask(it()); else setTimeout(() => ok() && ask(it()), 550); } // iTunes limita las consultas por minuto: solo cuando dejas de escribir
    };
    const mine = () => {
      shown = []; const ms = [...S.media.values()].filter((m) => m.kind === 'audio');
      list.replaceChildren(h('button', { class: 'btn acc', style: { width: '100%', margin: '6px 0 10px' }, onclick: () => pickAudioFile(startAt, quick) }, icon('file'), 'Importar audio de Archivos'),
        ...ms.map((m) => h('div', { class: 'it' }, h('div', { class: 'art' }, icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, fmt(m.dur))), h('button', { class: 'ibtn', style: { background: 'var(--acc)', color: '#000' }, onclick: () => openFragment(m, { startAt, quick }) }, icon('plus')))),
        ...(ms.length ? [] : [note('Aquí aparecerán las canciones y audios que uses. También puedes importar MP3, M4A o WAV desde la app Archivos.')]));
    };

    // buscar mientras escribes
    let typeT = 0;
    function typed(enter) {
      clearTimeout(typeT); const v = inp.value.trim();
      if (tab === 'free') { if (v.length > 1) { freeQ = v; show(enter); } return; }
      if (!v) { query = ''; if (tab === 'search') { tab = 'trend'; show(); } return; }
      if (v === query && tab === 'search' && !enter) return; query = v; tab = 'search'; show(enter);
    }
    inp.addEventListener('input', () => {
      if (IN_CLAUDE) return; clearTimeout(typeT); const v = inp.value.trim();
      if (tab !== 'free' && v.length > 1 && v !== query) { const g = guess(v); if (g.length) { req++; tab = 'search'; tabs.paint(tab); extra.replaceChildren(); render(g); } } // sugerencias al instante
      typeT = setTimeout(() => typed(false), results.has((tab === 'free' ? 'free:' : 'search:') + cleanT(v)) ? 0 : tab === 'free' ? 450 : v.length < 2 ? 350 : 170);
    });

    // al llegar al final de la lista se pide la página siguiente
    const more = new IntersectionObserver(async ([e]) => {
      const key = cur(), r = results.get(key); if (!e.isIntersecting || loadingMore || filling || !r || !r.more || shown !== r.songs || (tab !== 'search' && tab !== 'free')) return;
      loadingMore = true; const my = req;
      try {
        const x = tab === 'free' ? await openverse(freeQ, r.n + 1) : await deezerSearch(query, r.n), all = merge(r.songs, x.songs), extraSongs = all.slice(r.songs.length);
        remember(key, { it: r.it, songs: all, more: x.more && all.length < 200, n: tab === 'free' ? r.n + 1 : r.n + PAGE }); if (my === req) append(extraSongs, all);
      } catch (err) { console.warn(err); }
      if (my === req) { loadingMore = false; more.unobserve(end); more.observe(end); }
    }, { root: b, rootMargin: '600px' });
    more.observe(end); off = () => { more.disconnect(); clearTimeout(typeT); req++; };
    show();
  }, { full: true, onClose: () => { gone = true; onPlay = null; stopPreview(); off?.(); } });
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
  const pid = S.project?.id, ab = await getAudioBuffer(m); if (!pid || S.project?.id !== pid) return; if (!ab) return toast('No se pudo leer el audio');
  if (!m.peaks) computePeaks(m);
  const edit = editId && S.project.aud.find((a) => a.id === editId);
  const total = ab.duration, sp = edit?.speed || 1, T = projDur();
  const start = edit ? edit.start : startAt != null ? startAt : S.project.aud.length && S.t < T - 0.5 ? S.t : 0; // la primera canción, desde el principio; las demás, en el cabezal
  const projLen = Math.max(0, T - start) * sp; // lo que falta hasta el final del vídeo, medido en la canción
  let len = edit ? Math.min(edit.dur * sp, total) : clamp(projLen > 0.5 && !quick ? projLen : 15, Math.min(1, total), total), from = clamp(edit ? edit.in : total > 40 ? total * 0.3 : 0, 0, total - len);
  let sticker = false, src = null, raf = 0, t0 = 0;
  const stop = () => { try { src && src.stop(); } catch {} src = null; cancelAnimationFrame(raf); draw(); };
  const cv = h('canvas', { style: { width: '100%', height: '86px', display: 'block', touchAction: 'none', borderRadius: '12px', background: 'var(--s2)' } });
  const info = h('div', { class: 'note', style: { textAlign: 'center' } });
  let w = 0; const hh = 86, d = Math.min(3, devicePixelRatio || 1); let bars = null; // la onda se dibuja una vez en cada color y luego solo se recorta
  function wave() {
    w = cv.clientWidth || 320; cv.width = w * d; cv.height = hh * d; const pk = m.peaks || [], sx = w / total;
    bars = ['#5c5c63', '#ffd60a'].map((col) => {
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d'); x.scale(d, d); x.fillStyle = col; x.beginPath();
      for (let px = 0; px < w; px += 3) { const bh = Math.max(2, (pk[Math.floor((px / sx) * 50)] || 0) * (hh - 16)); x.rect(px, hh / 2 - bh / 2, 2, bh); } x.fill(); return c;
    });
  }
  function draw(ph = -1) {
    if (!bars || (cv.clientWidth && cv.clientWidth !== w)) wave();
    const x = cv.getContext('2d'), sx = w / total, a = from * sx, bw = len * sx; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, hh);
    x.drawImage(bars[0], 0, 0, w, hh); x.save(); x.beginPath(); x.rect(a, 0, bw, hh); x.clip(); x.clearRect(a, 0, bw, hh); x.fillStyle = 'rgba(255,214,10,.16)'; x.fillRect(a, 0, bw, hh); x.drawImage(bars[1], 0, 0, w, hh); x.restore();
    x.strokeStyle = '#ffd60a'; x.lineWidth = 2; x.strokeRect(a + 1, 1, bw - 2, hh - 2);
    if (ph >= 0) { x.fillStyle = '#fff'; x.fillRect(ph * sx, 0, 2, hh); }
    const t = `Desde ${fmt(from)} · ${fmtS(len)} de ${fmt(total)}`; if (info.textContent !== t) info.textContent = t;
  }
  const play = () => {
    unlockAudio(); stop(); const c = ac(); src = c.createBufferSource(); src.buffer = ab; src.connect(c.destination);
    t0 = c.currentTime; src.start(t0, from, len);
    const tick = () => { const p = from + (c.currentTime - t0); if (p >= from + len || !src) return stop(); draw(p); raf = requestAnimationFrame(tick); }; tick();
  };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); stop(); drag = { x: e.clientX, from }; });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; const sx = (w || 320) / total; from = clamp(drag.from + (e.clientX - drag.x) / sx, 0, Math.max(0, total - len)); draw(); });
  cv.addEventListener('pointerup', () => { if (drag) { drag = null; play(); } }); cv.addEventListener('pointercancel', () => (drag = null));
  const nudge = (d) => h('button', { class: 'btn sm', 'aria-label': d < 0 ? 'Empezar un poco antes' : 'Empezar un poco después', onclick: () => { from = clamp(from + d, 0, Math.max(0, total - len)); draw(); play(); } }, (d < 0 ? '−' : '+') + '0,1 s');
  openSheet('Elige el fragmento', (b) => {
    const art = m.meta?.artMid && S.media.get(m.meta.artMid);
    b.append(h('div', { class: 'it', style: { borderBottom: 0 } }, h('div', { class: 'art', style: { backgroundImage: art ? `url(${art.url})` : '' } }, art ? null : icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, m.meta?.artist || fmt(total)))));
    const lens = [5, 10, 15, 30, 60].filter((v) => v < total - 0.05).map((v) => [v, v + ' s']);
    if (projLen > 0.5 && projLen < total - 0.05 && !quick) lens.unshift([+projLen.toFixed(3), 'Vídeo']);
    lens.push([+total.toFixed(2), 'Entera']);
    b.append(seg(lens, lens.find(([v]) => Math.abs(v - len) < 0.05)?.[0] ?? '', (v) => { len = Math.min(+v, total); from = clamp(from, 0, total - len); draw(); play(); }), cv, info,
      h('div', { style: { display: 'flex', gap: '8px', margin: '10px 0', flexWrap: 'wrap' } },
        h('button', { class: 'btn sm', onclick: () => (src ? stop() : play()) }, icon('play'), 'Escuchar'),
        nudge(-0.1), nudge(0.1), (m.meta?.online || m.meta?.artMid) && !edit ? toggleRow('Sticker de canción', () => sticker, (v) => (sticker = v), { undo: false }) : null),
      note('Arrastra la zona amarilla para elegir qué parte suena, como en Instagram.'),
      h('button', { class: 'btn acc', style: { width: '100%', marginTop: '6px' }, onclick: () => {
        stop(); if (S.project?.id !== pid) return closeSheet(); touch();
        const now = edit && S.project.aud.find((a) => a.id === editId);
        if (now) { now.in = from; now.dur = len / sp; }
        else {
          const a = { ...mkAudio(m, start), in: from, dur: len, name: m.meta?.title || m.name };
          S.project.aud.push(a);
          if (quick) { const ph = S.project.main.filter((c) => c.kind === 'image'); for (const c of ph) c.out = Math.max(0.5, len / S.project.main.length); } // «Foto + canción»: las fotos duran lo que la canción
          if (sticker) S.project.ovl.push(mkSong(start, Math.min(len, Math.max(projDur(), 1)), { ...m.meta }));
          select({ k: 'aud', id: a.id });
        }
        changed(); if (quick) bus.emit('fit'); closeSheet(); toast(edit ? 'Fragmento actualizado' : 'Canción añadida');
      } }, edit ? 'Guardar fragmento' : 'Usar este fragmento'));
    requestAnimationFrame(() => draw());
  }, { onClose: stop });
}
