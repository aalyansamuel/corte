// Buscador de música estilo Instagram: canciones enteras y libres, éxitos (los 30 s que dan Deezer o iTunes) y tus propias canciones.
import { S, h, icon, toast, fmt, sleep, idle, dialog, promptDlg, IN_CLAUDE } from './core.js';
import { unlockAudio, hushUrl } from './sound.js';
import { openSheet, seg, note, label, btn } from './kit.js';
import { importBlob, addMeta } from './media.js';
import { openFragment } from './fragment.js';
import { cleanT, keyOf, mine, loadMine, listMine, owned, keepSong, dropSong, nameSong, songFile, useSong, pickSongs, fromName } from './songs.js';
import { library, ofStyle, find, styles, openverse, commons, paper, drawCover } from './free.js';

// ---------- servicios ----------
// En iPhone, Apple responde a las búsquedas de iTunes con un enlace a la app Música en vez de con datos:
// ahí no se le pregunta (antes cada búsqueda esperaba a que fallara dos veces antes de pasar a Deezer).
const HAS_ITUNES = !/iPhone|iPod/.test(navigator.userAgent);
const PAGE = 25, LIST = 100; // resultados por petición: al buscar y en las listas de éxitos
// las listas de «Populares»: Deezer las renueva a diario
const LISTS = [['top', 'Top', 'chart/0'], ['tiktok', 'TikTok', 'playlist/7560269622'], ['es', 'España', 'playlist/1116190041'], ['world', 'Mundo', 'playlist/3155776842'], ['latin', 'Latino', 'chart/197'], ['regg', 'Reguetón', 'chart/122'],
  ['pop', 'Pop', 'chart/132'], ['rap', 'Rap', 'chart/116'], ['dance', 'Dance', 'chart/113'], ['rock', 'Rock', 'chart/152'], ['rnb', 'R&B', 'chart/165'], ['asia', 'K-pop', 'chart/16']];
function jsonp(url, ms = 7000) {
  return new Promise((res, rej) => {
    const cb = '__cb' + Math.random().toString(36).slice(2), s = document.createElement('script');
    const end = (fn, v) => { clearTimeout(t); window[cb] = () => {}; setTimeout(() => delete window[cb], 20000); s.remove(); fn(v); };
    const t = setTimeout(() => end(rej, new Error('Tiempo de espera agotado')), ms);
    window[cb] = (d) => end(res, d); s.onerror = () => end(rej, new Error('Sin conexión')); s.async = true;
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + cb; document.head.append(s);
  });
}

const fromItunes = (x) => ({ id: 'it' + x.trackId, src: 'itunes', title: x.trackName, artist: x.artistName, thumb: x.artworkUrl100, art: (x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.'), preview: x.previewUrl, len: 30, full: (x.trackTimeMillis || 0) / 1000, genre: x.primaryGenreName, explicit: x.trackExplicitness === 'explicit' });
async function itunes(q, limit = 25) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { const j = await (await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&media=music&limit=${limit}&country=es`, { signal: c.signal })).json(); return (j.results || []).filter((x) => x.previewUrl).map(fromItunes); }
  finally { clearTimeout(t); }
}
const cover = (md5, n) => (md5 ? `https://cdn-images.dzcdn.net/images/cover/${md5}/${n}x${n}-000000-80-0-0.jpg` : ''); // 160 basta para la lista: pesa menos de la mitad que la de 250
const song = (id, title, artist, md5, explicit, rank, full, preview) => ({ id: 'dz' + id, src: 'deezer', title, artist, md5, thumb: cover(md5, 160), art: cover(md5, 500), preview, len: 30, full: full || 0, explicit: !!explicit, rank }); // len: lo que se puede escuchar; full: lo que dura de verdad
async function deezer(path, limit, from = 0, again = false) {
  const j = await jsonp(`https://api.deezer.com/${path}${path.includes('?') ? '&' : '?'}limit=${limit}&index=${from}`);
  if (j.error?.code === 4 && !again) { await sleep(1200); return deezer(path, limit, from, true); } // demasiadas consultas seguidas: un respiro y otra vez
  if (j.error || !j.data) throw new Error(j.error?.message || 'Deezer no responde');
  return { songs: j.data.filter((x) => x.preview).map((x) => song(x.id, x.title, x.artist?.name || '', x.album?.md5_image || x.md5_image, x.explicit_lyrics, x.rank, x.duration, x.preview)), more: !!j.next || j.data.length >= limit, n: from + limit };
}
const deezerSearch = (q, from = 0) => deezer('search?q=' + encodeURIComponent(q), PAGE, from);
// ---------- memoria: lo ya visto aparece al instante ----------
const hits = new Map(), seen = new Map(); // canciones conocidas, para sugerir desde la primera letra: las de las listas y las que han salido al buscar
const results = new Map();  // «lista:», «search:», «estilo:» o «libre:» + búsqueda -> { songs, more, n, at }
const FRESH = 9 * 60e3, DAY = 12 * 3600e3; // las direcciones de escucha de Deezer caducan a los 15 min; las listas se vuelven a pedir cada medio día
function learn(songs, into = seen) { // cada canción es siempre el mismo objeto: así, su dirección de escucha se renueva en todas partes
  return songs.map((s) => {
    const old = hits.get(s.id) || seen.get(s.id);
    if (old) { if (s.preview) old.preview = s.preview; if (s.full) old.full = s.full; if (into === hits && !hits.has(s.id)) { seen.delete(s.id); hits.set(s.id, old); } return old; }
    s._t = cleanT(s.title); s._a = cleanT(s.artist); s._k = ' ' + s._t + ' ' + s._a; into.set(s.id, s); if (seen.size > 1500) seen.delete(seen.keys().next().value); return s;
  });
}
// Las que encajan con lo escrito, de mejor a peor: por cómo empiezan el título o el artista y por lo populares que son
function guess(q, max = 20, strong = false, from = [hits, seen]) {
  const w = cleanT(q).split(' ').filter(Boolean), Q = w.join(' '), found = [], out = [], dup = new Set(); if (!w.length) return out;
  for (const m of from) for (const s of m.values()) {
    let pre = true, ok = true; for (const x of w) if (!s._k.includes(' ' + x)) { pre = false; if (strong || !s._k.includes(x)) { ok = false; break; } } if (!ok) continue;
    const t = s._t.startsWith(Q), a = s._a.startsWith(Q); if (strong && !t && !a) continue;
    found.push([(s._t === Q ? 25 : 0) + (t ? 40 : 0) + (a ? 45 : 0) + (pre ? 30 : 0) + (s.rank || 3e5) / 25e3, s]);
  }
  for (const [, s] of found.sort((x, y) => y[0] - x[0])) { const k = keyOf(s); if (dup.has(k)) continue; dup.add(k); if (out.push(s) >= max) break; }
  return out;
}
function remember(key, r) {
  const v = { ...r, songs: learn(r.songs, key.startsWith('lista:') ? hits : seen), at: Date.now() }; results.set(key, v);
  if (results.size > 60 + LISTS.length) for (const k of results.keys()) if (!/^(lista|estilo):/.test(k)) { results.delete(k); break; } return v;
}
// Las primeras 100 de cada lista se guardan en el dispositivo, sin las direcciones de escucha
const KEEP = 'corte-musica'; let woke = false;
function wake() {
  if (woke) return; woke = true;
  try {
    localStorage.removeItem('corte-tendencias'); const k = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (k?.v !== 1) return; // «full» se añadió después: si falta, llega al renovar la lista
    const all = learn(k.songs.map((x) => song(...x)), hits); for (const [id, at, ix] of k.lists) if (LISTS.some((l) => l[0] === id)) results.set('lista:' + id, { songs: ix.map((i) => all[i]).filter(Boolean), more: true, n: LIST, at });
  } catch {}
}
function store() {
  try {
    const at = new Map(), songs = [], lists = []; for (const [id] of LISTS) { const r = results.get('lista:' + id); if (r) lists.push([id, r.at, r.songs.slice(0, LIST).filter((s) => s.src === 'deezer').map((s) => { if (!at.has(s)) { at.set(s, songs.length); songs.push([s.id.slice(2), s.title, s.artist, s.md5, s.explicit ? 1 : 0, s.rank, s.full]); } return at.get(s); })]); }
    localStorage.setItem(KEEP, JSON.stringify({ v: 1, songs, lists }));
  } catch {}
}
const listP = new Map(); let storeT = 0;
const loadList = (id) => { // la primera página de una lista
  if (!listP.has(id)) listP.set(id, deezer(LISTS.find((l) => l[0] === id)[2] + '/tracks', LIST).catch((e) => { if (HAS_ITUNES && id === 'top') return itunes('top hits', 40).then((songs) => ({ songs, more: false })); throw e; })
    .then((r) => { const v = remember('lista:' + id, r); clearTimeout(storeT); storeT = setTimeout(() => idle(store, 3000), 1500); return v; }).finally(() => listP.delete(id)));
  return listP.get(id);
};
// las conexiones se abren antes de que hagan falta: así la primera búsqueda y la primera escucha no esperan por ellas
let heatAt = -1e9, links = [];
function heat() {
  if (performance.now() - heatAt < 30e3) return; heatAt = performance.now(); for (const l of links) l.remove();
  links = [['https://upload.wikimedia.org'], ['https://upload.wikimedia.org', ''], ['https://api.deezer.com'], ['https://cdnt-preview.dzcdn.net'], ['https://cdnt-preview.dzcdn.net', ''], ['https://cdn-images.dzcdn.net'], ...(HAS_ITUNES ? [['https://itunes.apple.com', ''], ['https://audio-ssl.itunes.apple.com', '']] : [])].map(([href, crossorigin]) => h('link', { rel: 'preconnect', href, crossorigin })); document.head.append(...links);
}
// se llama al abrir un proyecto: cuando toques «Música» ya está todo listo
export function prefetchMusic() {
  loadMine(); if (IN_CLAUDE) return; library(); if (navigator.onLine === false) return; wake(); heat();
  const c = results.get('lista:top'); if (!c || Date.now() - c.at > FRESH) loadList('top').catch(() => {});
}
// con el buscador abierto se van trayendo las demás listas, de una en una: de ahí salen las sugerencias
async function fillLists(going) {
  heat(); if (navigator.connection?.saveData) return; await sleep(600);
  for (const [id] of LISTS) { if (!going()) return; const r = results.get('lista:' + id); if (r && Date.now() - r.at < DAY) continue; await loadList(id).catch(() => {}); await sleep(120); }
}

// une las dos fuentes sin mover lo que ya se está viendo; guarda la versión de iTunes (mejor calidad) de cada canción
function merge(base, extra) {
  const by = new Map(base.map((s) => [keyOf(s), s])), add = [];
  for (const s of extra) { const m = by.get(keyOf(s)); if (!m) { by.set(keyOf(s), s); add.push(s); } else if (s.src === 'itunes' && m.src === 'deezer') m.hq = s; }
  return [...base, ...add];
}

// ---------- descarga ----------
const expired = (s) => { if (s.src === 'mine') return !s.preview; if (s.src !== 'deezer') return false; const m = /exp=(\d+)/.exec(s.preview || ''); return !s.preview || (m && +m[1] * 1000 < Date.now() + 20e3); };
async function freshUrl(s) { // pide una dirección nueva a Deezer si no la hay o ha caducado
  if (s.src === 'mine') return (s.preview ||= URL.createObjectURL(await songFile(s)));
  if (expired(s)) await (s._f ||= jsonp('https://api.deezer.com/track/' + s.id.slice(2)).then((j) => { if (j.preview) s.preview = j.preview; }).finally(() => (s._f = null)));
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
  if (song.src === 'mine') return useSong(song);
  const old = used.get(song.id); if (old && S.media.has(old)) return S.media.get(old);
  const job = grab(song); job.on = onPct; if (job.pct) onPct?.(job.pct);
  // audio y portada a la vez; si la portada tarda, no se espera por ella: se añade en cuanto llega
  const keep = (b) => b && importBlob(new Blob([b], { type: b.type || 'image/jpeg' }), { name: 'Portada', kind: 'image', src: 'art' }), own = song.src === 'free' ? () => drawCover(song) : () => null, from = song.hq?.art || song.art;
  const art = Promise.resolve(from ? fetch(from).then((r) => (r.ok ? r.blob() : own())).catch(own) : own()).then(keep).catch(() => null), { s, blob } = await job.p, img = await Promise.race([art, sleep(250)]);
  const meta = { title: song.title, artist: song.artist, thumb: song.thumb || '', full: song.full || 0, artMid: img?.id || null, license: s.license || null, ref: song.id, provider: s.src, online: true };
  const m = await importBlob(blob, { name: `${song.title} · ${song.artist}`, kind: 'audio', src: s.src, meta }); used.set(song.id, m.id); audioP.delete(song.id);
  if (!img) art.then((i) => i && S.media.has(m.id) && addMeta(m, { artMid: i.id })); return m;
}

// ---------- usar una canción ----------
// De un éxito solo hay una muestra de 30 s; todo lo demás es la canción entera
const isHit = (s) => s.src === 'deezer' || s.src === 'itunes';
async function pickSong(s, o, going, onPct) { // o: lo que necesita el selector; going: ¿sigue abierto el panel desde el que se pide?
  const m = await download(s, onPct); if (going()) await (isHit(s) ? openSample(m, o) : openFragment(m, o));
}
// El selector de una muestra. Su cabecera lleva a canciones enteras del mismo estilo
export function openSample(m, o = {}) {
  const long = innerWidth >= 390, { startAt, quick, editId } = o, g = seg([['cut', long ? 'Muestra · 30 s' : 'Muestra'], ['all', long ? 'Parecidas enteras' : 'Parecidas']], 'cut', async (v) => {
    if (v === 'cut') return; const style = (await Promise.race([styleOf(m), sleep(1200)])) || 'top'; if (g.isConnected) openMusic({ startAt, quick, editId, was: { tab: 'free', style, like: m.meta?.title || m.name, back: () => openSample(m, o) } });
  });
  styleOf(m); return openFragment(m, { ...o, tabs: g });
}
// ¿a cuál de nuestros estilos se parece? Lo dice el género del disco
const GENRE = { 116: 't', 132: 'p', 16: 'p', 81: 'p', 113: 'd', 106: 'd', 2: 'd', 152: 'k', 464: 'k', 85: 'k', 165: 'f', 169: 'f', 122: 'n', 197: 'n', 67: 'n', 71: 'n', 75: 'n', 144: 'n', 65: 'n', 129: 'j', 153: 'j', 98: 'q', 173: 'c', 466: 'a', 84: 'a', 95: 'm' };
const NAMED = [[/hip.?hop|rap/i, 't'], [/latin|urbano|reggae/i, 'n'], [/dance|electr|house|techno/i, 'd'], [/r&b|soul|funk/i, 'f'], [/rock|metal|altern|punk/i, 'k'], [/jazz|blues/i, 'j'], [/cl[aá]s/i, 'q'], [/country|folk|cantautor|singer/i, 'a'], [/soundtrack|sonora|cine/i, 'c'], [/pop/i, 'p']];
const kin = new Map(); // canción -> estilo
function styleOf(m) {
  const id = m.meta?.ref || '', known = hits.get(id) || seen.get(id), said = m.meta?.genre || known?.hq?.genre || known?.genre; if (!id || kin.has(id)) return kin.get(id) || Promise.resolve(null);
  const p = said ? Promise.resolve(NAMED.find(([re]) => re.test(said))?.[1] || null) : !id.startsWith('dz') ? Promise.resolve(null)
    : jsonp('https://api.deezer.com/track/' + id.slice(2)).then((t) => jsonp('https://api.deezer.com/album/' + t.album.id)).then((a) => [a.genre_id, ...(a.genres?.data || []).map((x) => x.id)].map((x) => GENRE[x]).find(Boolean) || null).catch(() => (kin.delete(id), null));
  kin.set(id, p); return p;
}

// ---------- escucha previa ----------
const pre = new Audio(); pre.preload = 'none'; let playing = null, onPlay = null, warmT = 0, preFree = false;
async function preview(song) {
  unlockAudio(); clearTimeout(warmT);
  if (playing === song.id) { stopPreview(); return; }
  playing = song.id; onPlay?.();
  if (expired(song)) { // hay que pedir la dirección; el permiso para sonar se consigue ya, con el toque, y mientras se calla lo anterior
    if (preFree) pre.pause(); else { pre.src = hushUrl(); pre.play().then(() => (preFree = true), () => {}); }
    await freshUrl(song).catch(() => {}); if (playing !== song.id) return;
  }
  // las enteras se dejan oír desde más adelante: al principio suele haber poco
  pre.src = song.preview + (song.len > 75 ? '#t=' + Math.round(song.len * 0.3) : ''); pre.play().then(() => (preFree = true), (e) => { if (e.name === 'AbortError' || playing !== song.id) return; playing = null; onPlay?.(); toast('No se pudo reproducir la vista previa'); });
  if (song.len <= 60 && song.src !== 'mine') warmT = setTimeout(() => playing === song.id && grab(song), 700); // si te quedas escuchándola, se va descargando
}
pre.addEventListener('ended', () => { if (pre.src === hushUrl()) return; playing = null; onPlay?.(); });
function stopPreview() { clearTimeout(warmT); pre.pause(); playing = null; onPlay?.(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stopPreview(); });

// ---------- hoja del buscador ----------
const TAGS = { t: 'trap', r: 'hip hop', p: 'pop', d: 'house', l: 'lofi', f: 'funk', k: 'rock', n: 'latin', m: 'funny', c: 'cinematic', e: 'sad piano', a: 'acoustic', s: 'synthwave', j: 'jazz', q: 'classical', x: 'christmas' }; // cómo sigue cada estilo en Openverse
let last = { tab: 'free', style: 'top', list: 'top' }; try { last = { ...last, ...JSON.parse(localStorage.getItem('corte-musica-vista')) }; } catch {} // se abre donde lo dejaste
const recall = (x) => { Object.assign(last, x); try { localStorage.setItem('corte-musica-vista', JSON.stringify(last)); } catch {} };
// tres sitios donde buscar; el campo de texto busca en el que estés. `was`: cómo estaba la lista, para volver a ella desde el selector.
// editId: la canción elegida sustituye a esa de la línea de tiempo. was.like: se llega desde la muestra de un éxito, a por algo parecido
export function openMusic({ startAt = null, quick = false, editId = null, was = null } = {}) {
  let tab = was?.tab || (IN_CLAUDE ? 'mine' : last.tab), query = was?.query || '', style = was?.style || (styles.some((s) => s[0] === last.style) ? last.style : 'top'), listId = LISTS.some((l) => l[0] === last.list) ? last.list : 'top', off = null, gone = false, filling = false; const { like = '', back = null } = was || {}; wake();
  const state = (b) => ({ startAt, quick, editId, was: { tab, query, style, like, back, top: b.scrollTop } }); // para volver aquí
  const top = h('div', { class: 'mhead' });
  openSheet(top, (b) => {
    const inp = h('input', { class: 'inp', type: 'search', enterkeyhint: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Buscar' }), field = () => { inp.placeholder = tab === 'free' ? 'Canción o estilo' : tab === 'mine' ? 'Buscar en tus canciones' : 'Canción o artista'; inp.value = query; };
    const form = h('form', { class: 'find', onsubmit: (e) => { e.preventDefault(); inp.blur(); typed(true); } }, icon('search'), inp);
    const go = (v) => { tab = v; if (!like) recall({ tab }); field(); b.scrollTop = 0; show(); }, tabs = seg([['free', 'Enteras'], ['pop', innerWidth < 350 ? 'Éxitos' : 'Éxitos · 30 s'], ['mine', 'Mi música']], tab, go);
    const extra = h('div'), list = h('div', { class: 'list' }), end = h('div', { style: { height: '1px' } }), jump = h('div', { class: 'jump' }), foot = note('');
    top.append(form); b.append(tabs, extra, list, end, jump, foot); field();

    // filas: se crean una vez y se reutilizan, así la lista no parpadea al llegar más resultados
    const rows = new Map(); let shown = [], raw = null, words = query; // words: lo que hay escrito; raw: la lista tal como llegó; shown: lo que se ve, con las tuyas por delante
    const lit = (r) => { const on = r._s.id === playing; r.classList.toggle('play', on); const b = r.lastChild; b.replaceChildren(icon(on ? 'pause' : 'play')); b.setAttribute('aria-label', (on ? 'Parar ' : 'Escuchar ') + r._s.title); };
    const row = (o, more = null) => {
      const s = owned(o) || o, k = o.id + (more ? '+' : ''); let r = rows.get(k); if (r && r._s === s) return r; // si la tienes entera, se usa la tuya
      r = h('div', { class: 'it song' }, h('div', { class: 'art', style: s.src === 'free' && { background: paper(s) } }, icon('music'), s.thumb && h('img', { src: s.thumb, loading: 'lazy', decoding: 'async', alt: '', onerror: (e) => e.target.remove() })),
        h('button', { class: 'tx use', 'aria-label': 'Usar ' + s.title }, h('b', {}, s.title), h('span', {}, [s.explicit && 'Explícita', s.artist, !isHit(s) && fmt(s.len), /NC/.test(s.license || '') && 'sin uso comercial'].filter(Boolean).join(' · '))), more, h('button', { class: 'ibtn pv' }));
      r._s = s; lit(r); rows.set(k, r); return r;
    };
    const say = (t) => { shown = []; list.replaceChildren(note(t)); };
    const mix = (l) => { const top = words && tab !== 'mine' ? guess(words, 4, false, [mine]) : []; if (!top.length) return l; const k = new Set(top.map(keyOf)); return [...top, ...l.filter((s) => !k.has(keyOf(s)))]; };
    const render = (l) => { const songs = mix((raw = l)); if (songs.length === shown.length && songs.every((s, i) => s === shown[i])) { shown = songs; return; } shown = songs;
      // primero lo que cabe en pantalla; el resto, justo después
      const first = songs.slice(0, 12), rest = songs.slice(12); filling = true; list.replaceChildren(...first.map((s) => row(s)));
      const fill = () => { if (shown !== songs) return; list.append(...rest.map((s) => row(s))); filling = false; more.unobserve(end); more.observe(end); };
      if (was?.top) { fill(); b.scrollTop = was.top; was = null; } else setTimeout(fill, 40);
    };
    const append = (songs, all) => { raw = all; const had = new Set(shown.map(keyOf)), add = songs.filter((s) => !had.has(keyOf(s)) || !query); shown = [...shown, ...add]; list.append(...add.map((s) => row(s))); };
    onPlay = () => { for (const r of rows.values()) if (r.classList.contains('play') !== (r._s.id === playing)) lit(r); };
    list.addEventListener('pointerdown', (e) => { const s = e.target.closest('.song')?._s; if (!s || e.target.closest('.opt3')) return; if (e.target.closest('.pv')) { if (expired(s)) freshUrl(s).catch(() => {}); } else if (s.len <= 60 && s.src !== 'mine') grab(s); }); // la descarga empieza al tocar, antes de soltar
    list.addEventListener('click', async (e) => {
      const r = e.target.closest('.song'); if (!r || e.target.closest('.opt3')) return; const s = r._s; if (e.target.closest('.pv')) return preview(s); // como en Instagram: ▶ la deja oír y tocar la canción la elige
      if (r._busy) return; unlockAudio(); stopPreview(); r._busy = true; r.lastChild.replaceChildren(h('i', { class: 'spin' }));
      const st = state(b), t0 = performance.now(); try { await pickSong(s, { startAt, quick, editId, back: () => openMusic(st) }, () => !gone, (p) => { if (performance.now() - t0 > 700) toast(`Descargando… ${Math.round(p * 100)} %`, 4000); }); if (gone) return; }
      catch (err) { console.error(err); toast(navigator.onLine === false ? 'Sin conexión: hace falta internet para traer esta canción' : 'No se pudo descargar esta canción', 3200); }
      r._busy = false; lit(r);
    });

    // carga: enseña primero lo que ya se sabe y completa según responde cada servicio
    let req = 0, loadingMore = false; const cur = () => (tab === 'free' ? (query ? 'libre:' + cleanT(query) : 'estilo:' + style) : query ? 'search:' + cleanT(query) : 'lista:' + listId);
    const fail = () => say(navigator.onLine === false ? 'Sin conexión. Puedes usar una canción tuya en «Mi música».' : 'El servicio de música no responde. Prueba otra vez o elige una de «Enteras».');
    const chips = (items, now, pick) => { const g = h('div', { class: 'strip' }, ...items.map(([v, n]) => h('button', { class: 'btn sm' + (v === now ? ' on' : ''), onclick: (e) => { for (const c of g.children) c.classList.toggle('on', c === e.currentTarget); b.scrollTop = 0; pick(v); } }, n))); return g; };
    let strip = ''; // qué tira de botones hay puesta: se rehace solo si cambia, para que no pierda su sitio
    const header = () => {
      const k = IN_CLAUDE || tab === 'mine' || words ? '' : tab; if (k === strip) return; strip = k; extra.replaceChildren(); if (!k) return;
      if (k === 'free' && like) extra.append(note(`«${like}» entera solo la tienen las apps con licencia de su sello, como Instagram. Estas son de su estilo y se usan enteras aquí mismo.`));
      extra.append(k === 'free' ? chips(styles, style, (v) => { style = v; if (!like) recall({ style }); show(); }) : chips(LISTS, listId, (v) => { listId = v; recall({ list: v }); show(); }));
      const on = extra.querySelector('.on'), g = extra.lastChild; if (on?.previousSibling) g.scrollLeft = on.offsetLeft - b.clientWidth / 2 + on.offsetWidth / 2;
    };
    const show = async (enter = false) => {
      const my = ++req, ok = () => my === req; loadingMore = false; words = query; tabs.paint(tab); header(); jump.replaceChildren();
      foot.textContent = tab === 'free' ? 'Completas y con permiso para usarlas en tus vídeos, de Wikimedia Commons y Openverse. Al exportar tendrás los créditos listos para copiar.' : tab === 'mine' ? '' : `De los éxitos, ${HAS_ITUNES ? 'Deezer y Apple solo dan' : 'Deezer solo da'} 30 s para escucharlos: la grabación entera es de los sellos y ninguna app sin su licencia puede ponértela. Si la tienes en un archivo, añádela en «Mi música» y aquí saldrá entera.`;
      if (tab === 'mine') return own();
      if (IN_CLAUDE) { foot.textContent = ''; return say('Dentro de Claude no se puede traer música de internet. Usa la versión de GitHub Pages o una canción tuya en «Mi música».'); }
      if (tab === 'free') return free(ok); if (!filled) { filled = true; fillLists(() => !gone); }
      const key = cur(), hit = results.get(key), good = hit && Date.now() - hit.at < FRESH, search = key.startsWith('search:');
      const wantIt = search && HAS_ITUNES && !hit?.it; if (hit) render(hit.songs); if (good && !wantIt) return;
      if (!search) { if (!hit) say('Cargando…'); try { const r = await loadList(listId); if (ok()) r.songs.length ? render(r.songs) : say('Sin resultados.'); } catch (e) { if (ok() && !hit) fail(); } return; }
      const q = query; let got = good ? hit : null, left = 0;
      if (!hit) { const g = guess(q); if (mix(g).length) render(g); else if (!shown.length || !list.querySelector('.song')) say('Buscando…'); }
      const take = (r) => { // lo que encaja de lleno y ya se estaba viendo se queda arriba: así nada se mueve justo cuando ibas a tocarlo
        got = remember(key, got ? { songs: merge(got.songs, r.songs), more: got.more || r.more, n: got.n || r.n, it: got.it || r.it } : { ...r, songs: merge(guess(q, 3, true), r.songs) });
        if (ok()) mix(got.songs).length ? render(got.songs) : say('Sin resultados.'); else if (!gone && query && tab === 'pop' && !results.has(cur())) { const g = guess(query); if (g.length) render(g); } // aún sin respuesta para lo último escrito: esto ya ayuda
      };
      const ask = (p) => { left++; p.then(take).catch(() => {}).finally(() => { if (--left || got || !ok()) return; if (shown.length) toast('El buscador no responde. Estas son canciones que ya conocía la app.', 3600); else fail(); }); };
      if (!good) ask(deezerSearch(q));
      if (wantIt) { const it = () => itunes(q).then((songs) => ({ songs, more: false, it: true })); if (enter) ask(it()); else setTimeout(() => ok() && ask(it()), 550); } // iTunes limita las consultas por minuto: solo cuando dejas de escribir
    };
    // Enteras: las que vienen con la app salen al momento; al buscar, se completan con lo que haya fuera
    let filled = false; const free = (ok) => {
      const key = cur(), had = results.get(key), q = query; if (!q) { const r = had || { songs: ofStyle(style), more: !!TAGS[style], n: 0, at: 0 }; results.set(key, r); return render(r.songs); }
      const Q = cleanT(q), fit = Math.round((innerWidth - 205) / 11), sure = find(q, 6).some((s) => s._t.startsWith(Q) || s._a.startsWith(Q)); // si no parece ninguna de estas, lo primero que se ofrece es buscarla entre los éxitos
      b.insertBefore(jump, sure ? foot : list); jump.replaceChildren(btn(`Buscar «${q.length > fit ? q.slice(0, fit - 1).trim() + '…' : q}» en Éxitos`, () => go('pop'), 'sm', icon('search')));
      if (had) return had.songs.length || mix([]).length ? render(had.songs) : say(`Ninguna canción libre coincide con «${q}».`);
      let got = { songs: find(q), more: false, n: 1, at: Date.now() }, left = 2, heard = 0; if (mix(got.songs).length) render(got.songs); else say('Buscando…');
      const done = (r) => { if (r) { heard++; got = { ...got, songs: merge(got.songs, r.songs), more: got.more || r.more }; if (ok() && r.songs.length) render(got.songs); } if (--left) return; if (heard) results.set(key, got); if (ok() && !mix(got.songs).length) say(heard ? `Ninguna canción libre coincide con «${q}».` : navigator.onLine === false ? 'Sin conexión: solo se puede buscar entre las que vienen con la app.' : 'El buscador no responde. Prueba otra vez en un momento.'); };
      if (cleanT(q).length < 3) { left = 1; return done({ songs: [] }); } // con una o dos letras, lo que hay en la app basta
      for (const p of [openverse(q), commons(q)]) p.then(done, () => done(null));
    };
    // tus canciones, y debajo los demás sonidos de este proyecto (voces, muestras…)
    const own = async () => {
      raw = null; shown = []; const my = req; await loadMine(); if (my !== req || !S.project) return; const w = cleanT(query).split(' ').filter(Boolean), fits = (k) => w.every((x) => k.includes(x)), st = state(b);
      const songs = listMine().filter((s) => fits(s._k)), inUse = new Set(S.project.aud.map((a) => a.mid)), rest = [...S.media.values()].filter((m) => m.kind === 'audio' && m.src !== 'mine' && (inUse.has(m.id) || !/deezer|itunes/.test(m.src)) && fits(cleanT(m.meta?.title || m.name) + ' ' + cleanT(m.meta?.artist)));
      list.replaceChildren(btn('Añadir canciones', () => addSongs(st, own), 'wide', icon('file')), ...songs.map((s) => row(s, h('button', { class: 'ibtn mut opt3', 'aria-label': 'Opciones de ' + s.title }, icon('more')))),
        songs.length || w.length ? '' : note('Elige MP3, M4A, WAV… de «Archivos», varios a la vez, o un vídeo para usar su sonido. Solo hace falta una vez: se quedan enteras en la app, valen para todos tus proyectos y salen también al buscar.'), w.length && !songs.length && !rest.length ? note('Ninguna de tus canciones coincide.') : '',
        ...(rest.length ? [label('En este proyecto'), ...rest.map((m) => h('button', { class: 'it', onclick: () => { unlockAudio(); openFragment(m, { startAt, quick, editId, back: () => openMusic(st) }); } }, h('div', { class: 'art' }, icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, [m.meta?.artist, fmt(m.dur)].filter(Boolean).join(' · ')))))] : []));
    };
    async function addSongs(st, then) {
      unlockAudio(); const files = await pickSongs(); if (!files.length) return; const bt = list.querySelector('.btn'), say = (t) => bt?.replaceChildren(h('i', { class: 'spin' }), t); if (bt) bt.disabled = true; let last = null, bad = 0, long = 0;
      for (const [i, f] of files.entries()) { say(files.length > 1 ? `Guardando ${i + 1} de ${files.length}…` : 'Guardando…'); try { last = await keepSong(f); } catch (e) { console.warn(e); if (e.message === 'larga') long++; else bad++; } }
      if (long) toast('Las grabaciones de más de 20 minutos no caben: recórtalas antes', 4500); else if (bad) toast(bad === files.length ? 'No se pudo leer ' + (bad > 1 ? 'ninguno de esos archivos' : 'ese archivo') : `${bad} ${bad > 1 ? 'archivos no se han podido' : 'archivo no se ha podido'} leer`, 4000); if (last?._file) toast('No queda sitio para guardarla: podrás usarla hasta que cierres la app', 5000);
      if (gone) return; if (files.length === 1 && last) try { return void (await openFragment(await useSong(last), { startAt, quick, editId, back: () => openMusic(st) })); } catch (e) { console.warn(e); } then(); // una sola: directa a elegir el trozo
    }
    list.addEventListener('click', async (e) => { // «⋯» de una canción tuya
      const s = e.target.closest('.opt3')?.closest('.song')?._s; if (!s) return;
      const v = await dialog({ title: s.title, buttons: [{ label: 'Cambiar nombre', value: 'ren' }, { label: 'Quitar de mi música', value: 'del', danger: true }], cancel: true, stack: true });
      if (v === 'ren') { const n = await promptDlg('Artista - Título', [s.artist, s.title].filter(Boolean).join(' - ')); if (n) { const q = fromName(n + '.mp3'); await nameSong(s, q.title, q.artist); rows.clear(); } }
      else if (v === 'del') { if (playing === s.id) stopPreview(); await dropSong(s); rows.clear(); } if (v && !gone && tab === 'mine') { req++; own(); }
    });

    // Buscar mientras escribes: lo conocido sale al instante y la consulta se manda ya con la primera pulsación; si escribes
    // muy deprisa, como mucho una cada 130 ms (Deezer admite 50 cada 5 s). En «Enteras», cuando haces una pausa
    let typeT = 0, askAt = 0;
    function typed(enter) {
      clearTimeout(typeT); const v = inp.value.trim(); askAt = performance.now(); if (tab === 'mine') { query = v; return own(); }
      if (v === query && !enter) return; query = v; b.scrollTop = 0; show(enter);
    }
    inp.addEventListener('input', () => {
      if (tab === 'mine') return typed(false); if (IN_CLAUDE) return; clearTimeout(typeT); const v = inp.value.trim(), known = results.has((tab === 'free' ? 'libre:' : 'search:') + cleanT(v));
      if (v && v !== query && !known) { words = v; const g = tab === 'free' ? find(v) : guess(v); if (mix(g).length) { req++; header(); render(g); } }
      const wait = !v || known ? 0 : tab === 'free' ? 500 : v.length < 2 ? 250 : askAt + 130 - performance.now();
      if (wait > 0) typeT = setTimeout(() => typed(false), wait); else typed(false);
    });

    // al llegar al final de la lista se pide la página siguiente
    const more = new IntersectionObserver(async ([e]) => {
      const key = cur(), r = results.get(key); if (!e.isIntersecting || loadingMore || filling || !r || !r.more || raw !== r.songs || tab === 'mine') return;
      const my = req, lib = tab === 'free'; if (lib && b.scrollTop < 40) return void b.addEventListener('scroll', () => { more.unobserve(end); more.observe(end); }, { once: true, passive: true }); // las de fuera, solo si sigues bajando
      loadingMore = true;
      try {
        const x = lib ? { ...(await openverse(query || TAGS[style], r.n + 1)), n: r.n + 1 } : query ? await deezerSearch(query, r.n) : await deezer(LISTS.find((l) => l[0] === listId)[2] + '/tracks', LIST, r.n), n0 = r.songs.length, all = merge(r.songs, lib ? x.songs : learn(x.songs));
        const v = { ...r, songs: all, more: x.more && all.length < 600, n: x.n }; results.set(key, v); if (my === req) append(all.slice(n0), all);
      } catch (err) { console.warn(err); if (lib) results.set(key, { ...r, more: false }); }
      if (my === req) { loadingMore = false; more.unobserve(end); more.observe(end); }
    }, { root: b, rootMargin: '600px' });
    more.observe(end); off = () => { more.disconnect(); clearTimeout(typeT); req++; };
    show();
  }, { full: true, back, onClose: () => { gone = true; onPlay = null; stopPreview(); off?.(); } });
}
