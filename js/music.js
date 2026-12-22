// Buscador de música estilo Instagram: Deezer, iTunes y música libre de Openverse.
import { S, h, icon, toast, fmt, unlockAudio, sleep, IN_CLAUDE } from './core.js';
import { openSheet, seg, note, btn } from './kit.js';
import { importBlob, addMeta } from './media.js';
import { openFragment } from './fragment.js';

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
  // audio y portada a la vez; si la portada tarda, no se espera por ella: se añade en cuanto llega
  const cover = (u) => fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => b && importBlob(new Blob([b], { type: b.type || 'image/jpeg' }), { name: 'Portada', kind: 'image', src: 'art' })).catch(() => null);
  const art = song.art ? cover(song.hq?.art || song.art) : null, { s, blob } = await job.p, img = art && (await Promise.race([art, sleep(250)]));
  const meta = { title: song.title, artist: song.artist, artMid: img?.id || null, license: s.license || null, attribution: s.attribution || null, provider: s.src, online: true };
  const m = await importBlob(blob, { name: `${song.title} · ${song.artist}`, kind: 'audio', src: s.src, meta }); used.set(song.id, m.id); audioP.delete(song.id);
  if (art && !img) art.then((i) => i && S.media.has(m.id) && addMeta(m, { artMid: i.id })); return m;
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
const OV_TAGS = [['lofi', 'Lo-fi'], ['pop', 'Pop'], ['cinematic', 'Cine'], ['acoustic', 'Acústica'], ['electronic', 'Electrónica'], ['hip hop', 'Hip hop'], ['piano', 'Piano'], ['ambient', 'Ambiente'], ['happy', 'Alegre']];
// tres sitios donde buscar; el campo de texto busca en el que estés. `was`: cómo estaba la lista, para volver a ella desde el selector de fragmento
export function openMusic({ startAt = null, quick = false, was = null } = {}) {
  let tab = was?.tab || (IN_CLAUDE ? 'mine' : 'pop'), query = was?.query || '', freeQ = was?.freeQ || 'lofi', off = null, gone = false;
  const state = (b) => ({ startAt, quick, was: { tab, query, freeQ, top: b.scrollTop } }); // para volver aquí
  const top = h('div', { class: 'mhead' });
  openSheet(top, (b) => {
    const inp = h('input', { class: 'inp', type: 'search', placeholder: 'Canción o artista', enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Buscar' }), field = () => { inp.placeholder = tab === 'free' ? 'Género, ambiente o autor' : 'Canción o artista'; inp.value = tab !== 'free' ? query : OV_TAGS.some((t) => t[0] === freeQ) ? '' : freeQ; };
    const form = h('form', { class: 'find', onsubmit: (e) => { e.preventDefault(); inp.blur(); typed(true); } }, icon('search'), inp);
    const tabs = seg([['pop', 'Populares'], ['free', 'Sin copyright'], ['mine', 'Mis audios']], tab, (v) => { tab = v; field(); b.scrollTop = 0; show(); });
    const extra = h('div'), list = h('div', { class: 'list' }), end = h('div', { style: { height: '1px' } }), foot = note('');
    top.append(form, h('span', {}, 'Mis audios')); b.append(tabs, extra, list, end, foot); field();

    // filas: se crean una vez y se reutilizan, así la lista no parpadea al llegar más resultados
    const rows = new Map(); let shown = [], filling = false;
    const row = (s) => {
      let r = rows.get(s.id); if (r) { r._s = s; return r; }
      r = h('div', { class: 'it song' + (playing === s.id ? ' play' : ''), role: 'button', 'aria-label': 'Escuchar ' + s.title }, h('div', { class: 'art' }, icon('music'), s.thumb && h('img', { src: s.thumb, loading: 'lazy', decoding: 'async', alt: '', onerror: (e) => e.target.remove() }), icon('pause')),
        h('div', { class: 'tx' }, h('b', {}, s.title), h('span', {}, [s.explicit && 'Explícita', s.artist, s.license, s.len > 31 && fmt(s.len)].filter(Boolean).join(' · '))), h('button', { class: 'ibtn use', 'aria-label': 'Usar ' + s.title }, icon('plus')));
      r._s = s; rows.set(s.id, r); return r;
    };
    const say = (t) => { shown = []; list.replaceChildren(note(t)); };
    const render = (songs) => { if (songs.length === shown.length && songs.every((s, i) => s === shown[i])) { shown = songs; return; } shown = songs;
      // primero lo que cabe en pantalla; el resto, justo después
      const first = songs.slice(0, 12), rest = songs.slice(12); filling = true; list.replaceChildren(...first.map(row));
      const fill = () => { if (shown !== songs) return; list.append(...rest.map(row)); filling = false; more.unobserve(end); more.observe(end); };
      if (was?.top) { fill(); b.scrollTop = was.top; was = null; } else setTimeout(fill, 40);
    };
    const append = (songs, all) => { shown = all; list.append(...songs.map(row)); };
    onPlay = () => { for (const [id, r] of rows) r.classList.toggle('play', id === playing); };
    list.addEventListener('pointerdown', (e) => { const r = e.target.closest('.use')?.parentNode; if (r?._s && r._s.len <= 60) grab(r._s); }); // la descarga empieza al tocar, antes de soltar
    list.addEventListener('click', async (e) => {
      const r = e.target.closest('.song'); if (!r) return; const s = r._s, use = e.target.closest('.use');
      if (!use) return preview(s);
      if (use.disabled) return; unlockAudio(); stopPreview(); use.disabled = true; use.replaceChildren(h('i', { class: 'spin' }));
      try { const m = await download(s, (p) => { if (s.len > 60) toast(`Descargando… ${Math.round(p * 100)} %`, 4000); }); if (gone) return; const st = state(b); await openFragment(m, { startAt, quick, back: () => openMusic(st) }); if (gone) return; }
      catch (err) { console.error(err); toast('No se pudo descargar esta canción'); }
      use.disabled = false; use.replaceChildren(icon('plus'));
    });

    // carga: enseña primero lo que ya se sabe y completa según responde cada servicio
    let req = 0, loadingMore = false; const cur = () => (tab === 'free' ? 'free:' + cleanT(freeQ) : query ? 'search:' + cleanT(query) : 'trend:');
    const fail = (e) => say(/Demasiadas/.test(e?.message) ? e.message : navigator.onLine === false ? 'Sin conexión. Puedes usar un audio tuyo en «Mis audios».' : 'El servicio de música no responde. Prueba otra vez o usa un audio tuyo en «Mis audios».');
    const show = async (enter = false) => {
      const my = ++req, ok = () => my === req; loadingMore = false; tabs.paint(tab); extra.replaceChildren(); top.classList.toggle('mine', tab === 'mine');
      foot.textContent = tab === 'free' ? 'Canciones enteras con licencia Creative Commons, vía Openverse. Menciona al autor si la licencia lo pide.' : tab === 'mine' ? '' : `Fragmentos de 30 s de Deezer${HAS_ITUNES ? ' e iTunes' : ''}, para uso personal. Para publicar sin riesgo de que te silencien el vídeo, usa «Sin copyright».`;
      if (tab === 'mine') return mine();
      if (IN_CLAUDE) { foot.textContent = ''; return say('Dentro de Claude no se puede buscar música en internet. Usa la versión de GitHub Pages o un audio tuyo en «Mis audios».'); }
      if (tab === 'free') extra.append(h('div', { class: 'strip' }, ...OV_TAGS.map(([q, n]) => h('button', { class: 'btn sm' + (q === freeQ ? ' on' : ''), onclick: () => { freeQ = q; field(); show(); } }, n))));
      const key = cur(), hit = results.get(key), good = hit && Date.now() - hit.at < FRESH, search = key.startsWith('search:');
      const wantIt = search && HAS_ITUNES && !hit?.it; if (hit) render(hit.songs); if (good && !wantIt) return;
      if (tab === 'free') { if (!hit) say('Cargando…'); try { const r = await openverse(freeQ); remember(key, { ...r, n: 1 }); if (ok()) r.songs.length ? render(r.songs) : say('Sin resultados.'); } catch (e) { if (ok()) fail(e); } return; }
      if (!search) { if (!hit) say('Cargando…'); try { const r = await loadTrend(); if (ok()) render(r.songs); } catch (e) { if (ok() && !hit) fail(e); } return; }
      const q = query; let got = good ? hit : null, left = 0, err = null;
      if (!hit) { const g = guess(q); if (g.length) render(g); else if (!shown.length || !list.querySelector('.song')) say('Buscando…'); }
      const take = (r) => { got = got ? { songs: merge(got.songs, r.songs), more: got.more || r.more, n: got.n || r.n, it: got.it || r.it } : r; remember(key, got); if (ok()) got.songs.length ? render(got.songs) : say('Sin resultados.'); };
      const ask = (p) => { left++; p.then(take).catch((e) => (err = e)).finally(() => { if (!--left && !got && ok()) fail(err); }); };
      if (!good) ask(deezerSearch(q).then((r) => ({ ...r, n: PAGE })));
      if (wantIt) { const it = () => itunes(q).then((songs) => ({ songs, more: false, it: true })); if (enter) ask(it()); else setTimeout(() => ok() && ask(it()), 550); } // iTunes limita las consultas por minuto: solo cuando dejas de escribir
    };
    const mine = () => {
      shown = []; const ms = [...S.media.values()].filter((m) => m.kind === 'audio'), st = state(b);
      list.replaceChildren(btn('Importar de Archivos', () => pickAudioFile(startAt, quick, () => openMusic(st)), 'wide', icon('file')),
        ...ms.map((m) => h('button', { class: 'it', onclick: () => { unlockAudio(); openFragment(m, { startAt, quick, back: () => openMusic(st) }); } }, h('div', { class: 'art' }, icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, [m.meta?.artist, fmt(m.dur)].filter(Boolean).join(' · '))))),
        ms.length ? '' : note('MP3, M4A, WAV… Los audios que uses en el proyecto aparecerán aquí.'));
    };

    // buscar mientras escribes
    let typeT = 0;
    function typed(enter) {
      clearTimeout(typeT); const v = inp.value.trim();
      if (tab === 'free') { if (v.length > 1 && (v !== freeQ || enter)) { freeQ = v; show(enter); } return; }
      if (v === query && !enter) return; query = v; b.scrollTop = 0; show(enter);
    }
    inp.addEventListener('input', () => {
      if (IN_CLAUDE) return; clearTimeout(typeT); const v = inp.value.trim();
      if (tab !== 'free' && v.length > 1 && v !== query) { const g = guess(v); if (g.length) { req++; render(g); } } // sugerencias al instante
      typeT = setTimeout(() => typed(false), !v || results.has((tab === 'free' ? 'free:' : 'search:') + cleanT(v)) ? 0 : tab === 'free' ? 450 : v.length < 2 ? 350 : 170);
    });

    // al llegar al final de la lista se pide la página siguiente
    const more = new IntersectionObserver(async ([e]) => {
      const key = cur(), r = results.get(key); if (!e.isIntersecting || loadingMore || filling || !r || !r.more || shown !== r.songs || key === 'trend:' || tab === 'mine') return;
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
export function pickAudioFile(startAt = null, quick = false, back = null) {
  unlockAudio(); const f = document.getElementById('fAudio'); f.value = '';
  f.onchange = async () => {
    const file = f.files[0]; if (!file) return; toast('Importando audio…', 6000);
    try { const m = await importBlob(file, { name: file.name.replace(/\.[^.]+$/, ''), kind: 'audio' }); toast('Listo', 800); openFragment(m, { startAt, quick, back }); }
    catch (e) { toast('No se pudo leer ese audio'); }
  };
  f.click();
}
