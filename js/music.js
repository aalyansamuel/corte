// Buscador de música estilo Instagram: Deezer, iTunes y música libre de Openverse.
import { S, h, icon, toast, fmt, sleep, idle, IN_CLAUDE } from './core.js';
import { unlockAudio, hushUrl } from './sound.js';
import { openSheet, seg, note, btn } from './kit.js';
import { importBlob, addMeta } from './media.js';
import { openFragment } from './fragment.js';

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
const cleanT = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const norm = (s) => cleanT((s || '').replace(/\(.*?\)|\[.*?\]|\s(feat|ft)\..*$/gi, ''));
const keyOf = (s) => (s._id ||= norm(s.title) + '|' + norm(s.artist).split(' ')[0]);

const fromItunes = (x) => ({ id: 'it' + x.trackId, src: 'itunes', title: x.trackName, artist: x.artistName, thumb: x.artworkUrl100, art: (x.artworkUrl100 || '').replace(/\/\d+x\d+bb\./, '/600x600bb.'), preview: x.previewUrl, len: 30, explicit: x.trackExplicitness === 'explicit' });
async function itunes(q, limit = 25) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 6000);
  try { const j = await (await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&media=music&limit=${limit}&country=es`, { signal: c.signal })).json(); return (j.results || []).filter((x) => x.previewUrl).map(fromItunes); }
  finally { clearTimeout(t); }
}
const cover = (md5, n) => (md5 ? `https://cdn-images.dzcdn.net/images/cover/${md5}/${n}x${n}-000000-80-0-0.jpg` : ''); // 160 basta para la lista: pesa menos de la mitad que la de 250
const song = (id, title, artist, md5, explicit, rank, preview) => ({ id: 'dz' + id, src: 'deezer', title, artist, md5, thumb: cover(md5, 160), art: cover(md5, 500), preview, len: 30, explicit: !!explicit, rank });
async function deezer(path, limit, from = 0, again = false) {
  const j = await jsonp(`https://api.deezer.com/${path}${path.includes('?') ? '&' : '?'}limit=${limit}&index=${from}`);
  if (j.error?.code === 4 && !again) { await sleep(1200); return deezer(path, limit, from, true); } // demasiadas consultas seguidas: un respiro y otra vez
  if (j.error || !j.data) throw new Error(j.error?.message || 'Deezer no responde');
  return { songs: j.data.filter((x) => x.preview).map((x) => song(x.id, x.title, x.artist?.name || '', x.album?.md5_image || x.md5_image, x.explicit_lyrics, x.rank, x.preview)), more: !!j.next || j.data.length >= limit, n: from + limit };
}
const deezerSearch = (q, from = 0) => deezer('search?q=' + encodeURIComponent(q), PAGE, from);
async function openverse(q, page = 1) { // sin cuenta, Openverse da como máximo 20 por página
  const r = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=20&page=${page}&category=music`);
  if (r.status === 429) throw new Error('Demasiadas búsquedas seguidas: espera un minuto.'); if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), list = j.results || [];
  return { n: page, more: list.length >= 20 && page < 12, songs: list.filter((x) => x.url).map((x) => ({ id: 'ov' + x.id, src: 'openverse', title: x.title || 'Sin título', artist: x.creator || '', thumb: x.thumbnail, art: x.thumbnail, preview: x.url, len: (x.duration || 0) / 1000, license: `${(x.license || '').toUpperCase()} ${x.license_version || ''}`.trim(), attribution: x.attribution, provider: x.source })) };
}

// ---------- memoria: lo ya visto aparece al instante ----------
const hits = new Map(), seen = new Map(); // canciones conocidas, para sugerir desde la primera letra: las de las listas y las que han salido al buscar
const results = new Map();  // «lista:», «search:» o «free:» + búsqueda -> { songs, more, n, at }
const FRESH = 9 * 60e3, DAY = 12 * 3600e3; // las direcciones de escucha de Deezer caducan a los 15 min; las listas se vuelven a pedir cada medio día
function learn(songs, into = seen) { // cada canción es siempre el mismo objeto: así, su dirección de escucha se renueva en todas partes
  return songs.map((s) => {
    if (s.src === 'openverse') return s; const old = hits.get(s.id) || seen.get(s.id);
    if (old) { if (s.preview) old.preview = s.preview; if (into === hits && !hits.has(s.id)) { seen.delete(s.id); hits.set(s.id, old); } return old; }
    s._t = cleanT(s.title); s._a = cleanT(s.artist); s._k = ' ' + s._t + ' ' + s._a; into.set(s.id, s); if (seen.size > 1500) seen.delete(seen.keys().next().value); return s;
  });
}
// Las que encajan con lo escrito, de mejor a peor: por cómo empiezan el título o el artista y por lo populares que son
function guess(q, max = 20, strong = false) {
  const w = cleanT(q).split(' ').filter(Boolean), Q = w.join(' '), found = [], out = [], dup = new Set(); if (!w.length) return out;
  for (const m of [hits, seen]) for (const s of m.values()) {
    let pre = true, ok = true; for (const x of w) if (!s._k.includes(' ' + x)) { pre = false; if (strong || !s._k.includes(x)) { ok = false; break; } } if (!ok) continue;
    const t = s._t.startsWith(Q), a = s._a.startsWith(Q); if (strong && !t && !a) continue;
    found.push([(s._t === Q ? 25 : 0) + (t ? 40 : 0) + (a ? 45 : 0) + (pre ? 30 : 0) + (s.rank || 3e5) / 25e3, s]);
  }
  for (const [, s] of found.sort((x, y) => y[0] - x[0])) { const k = keyOf(s); if (dup.has(k)) continue; dup.add(k); if (out.push(s) >= max) break; }
  return out;
}
function remember(key, r) {
  const v = { ...r, songs: learn(r.songs, key.startsWith('lista:') ? hits : seen), at: Date.now() }; results.set(key, v);
  if (results.size > 60 + LISTS.length) for (const k of results.keys()) if (!k.startsWith('lista:')) { results.delete(k); break; } return v;
}
// Las primeras 100 de cada lista se guardan en el dispositivo, sin las direcciones de escucha
const KEEP = 'corte-musica'; let woke = false;
function wake() {
  if (woke) return; woke = true;
  try {
    localStorage.removeItem('corte-tendencias'); const k = JSON.parse(localStorage.getItem(KEEP) || 'null'); if (k?.v !== 1) return;
    const all = learn(k.songs.map((x) => song(...x)), hits); for (const [id, at, ix] of k.lists) if (LISTS.some((l) => l[0] === id)) results.set('lista:' + id, { songs: ix.map((i) => all[i]).filter(Boolean), more: true, n: LIST, at });
  } catch {}
}
function store() {
  try {
    const at = new Map(), songs = [], lists = []; for (const [id] of LISTS) { const r = results.get('lista:' + id); if (r) lists.push([id, r.at, r.songs.slice(0, LIST).filter((s) => s.src === 'deezer').map((s) => { if (!at.has(s)) { at.set(s, songs.length); songs.push([s.id.slice(2), s.title, s.artist, s.md5, s.explicit ? 1 : 0, s.rank]); } return at.get(s); })]); }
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
  links = [['https://api.deezer.com'], ['https://cdnt-preview.dzcdn.net'], ['https://cdnt-preview.dzcdn.net', ''], ['https://cdn-images.dzcdn.net'], ...(HAS_ITUNES ? [['https://itunes.apple.com', ''], ['https://audio-ssl.itunes.apple.com', '']] : [])].map(([href, crossorigin]) => h('link', { rel: 'preconnect', href, crossorigin })); document.head.append(...links);
}
// se llama al abrir un proyecto: cuando toques «Música» ya está todo listo
export function prefetchMusic() {
  if (IN_CLAUDE || navigator.onLine === false) return; wake(); heat();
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
const expired = (s) => { if (s.src !== 'deezer') return false; const m = /exp=(\d+)/.exec(s.preview || ''); return !s.preview || (m && +m[1] * 1000 < Date.now() + 20e3); };
async function freshUrl(s) { // pide una dirección nueva a Deezer si no la hay o ha caducado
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
  const old = used.get(song.id); if (old && S.media.has(old)) return S.media.get(old);
  const job = grab(song); job.on = onPct; if (job.pct) onPct?.(job.pct);
  // audio y portada a la vez; si la portada tarda, no se espera por ella: se añade en cuanto llega
  const image = (u) => fetch(u).then((r) => (r.ok ? r.blob() : null)).then((b) => b && importBlob(new Blob([b], { type: b.type || 'image/jpeg' }), { name: 'Portada', kind: 'image', src: 'art' })).catch(() => null);
  const art = song.art ? image(song.hq?.art || song.art) : null, { s, blob } = await job.p, img = art && (await Promise.race([art, sleep(250)]));
  const meta = { title: song.title, artist: song.artist, artMid: img?.id || null, license: s.license || null, attribution: s.attribution || null, provider: s.src, online: true };
  const m = await importBlob(blob, { name: `${song.title} · ${song.artist}`, kind: 'audio', src: s.src, meta }); used.set(song.id, m.id); audioP.delete(song.id);
  if (art && !img) art.then((i) => i && S.media.has(m.id) && addMeta(m, { artMid: i.id })); return m;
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
  pre.src = song.preview; pre.play().then(() => (preFree = true), (e) => { if (e.name === 'AbortError' || playing !== song.id) return; playing = null; onPlay?.(); toast('No se pudo reproducir la vista previa'); });
  if (song.len <= 60) warmT = setTimeout(() => playing === song.id && grab(song), 700); // si te quedas escuchándola, se va descargando
}
pre.addEventListener('ended', () => { if (pre.src === hushUrl()) return; playing = null; onPlay?.(); });
function stopPreview() { clearTimeout(warmT); pre.pause(); playing = null; onPlay?.(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && playing) stopPreview(); });

// ---------- hoja del buscador ----------
let listId = 'top'; // la última lista elegida en «Populares»
const OV_TAGS = [['lofi', 'Lo-fi'], ['pop', 'Pop'], ['cinematic', 'Cine'], ['acoustic', 'Acústica'], ['electronic', 'Electrónica'], ['hip hop', 'Hip hop'], ['piano', 'Piano'], ['ambient', 'Ambiente'], ['happy', 'Alegre']];
// tres sitios donde buscar; el campo de texto busca en el que estés. `was`: cómo estaba la lista, para volver a ella desde el selector de fragmento
export function openMusic({ startAt = null, quick = false, was = null } = {}) {
  let tab = was?.tab || (IN_CLAUDE ? 'mine' : 'pop'), query = was?.query || '', freeQ = was?.freeQ || 'lofi', off = null, gone = false; wake();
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
    list.addEventListener('pointerdown', (e) => { const s = e.target.closest('.song')?._s; if (!s) return; if (!e.target.closest('.use')) { if (expired(s)) freshUrl(s).catch(() => {}); } else if (s.len <= 60) grab(s); }); // la descarga empieza al tocar, antes de soltar
    list.addEventListener('click', async (e) => {
      const r = e.target.closest('.song'); if (!r) return; const s = r._s, use = e.target.closest('.use');
      if (!use) return preview(s);
      if (use.disabled) return; unlockAudio(); stopPreview(); use.disabled = true; use.replaceChildren(h('i', { class: 'spin' }));
      try { const m = await download(s, (p) => { if (s.len > 60) toast(`Descargando… ${Math.round(p * 100)} %`, 4000); }); if (gone) return; const st = state(b); await openFragment(m, { startAt, quick, back: () => openMusic(st) }); if (gone) return; }
      catch (err) { console.error(err); toast('No se pudo descargar esta canción'); }
      use.disabled = false; use.replaceChildren(icon('plus'));
    });

    // carga: enseña primero lo que ya se sabe y completa según responde cada servicio
    let req = 0, loadingMore = false; const cur = () => (tab === 'free' ? 'free:' + cleanT(freeQ) : query ? 'search:' + cleanT(query) : 'lista:' + listId);
    const fail = (e) => say(/Demasiadas/.test(e?.message) ? e.message : navigator.onLine === false ? 'Sin conexión. Puedes usar un audio tuyo en «Mis audios».' : 'El servicio de música no responde. Prueba otra vez o usa un audio tuyo en «Mis audios».');
    const chips = (items, now, pick) => { const g = h('div', { class: 'strip' }, ...items.map(([v, n]) => h('button', { class: 'btn sm' + (v === now ? ' on' : ''), onclick: (e) => { for (const c of g.children) c.classList.toggle('on', c === e.currentTarget); b.scrollTop = 0; pick(v); } }, n))); return g; };
    let strip = ''; // qué tira de botones hay puesta: se rehace solo si cambia, para que no pierda su sitio
    const header = () => {
      const k = IN_CLAUDE || tab === 'mine' || (tab === 'pop' && query) ? '' : tab; if (k === strip) return; strip = k; extra.replaceChildren(); if (!k) return;
      extra.append(k === 'free' ? chips(OV_TAGS, freeQ, (v) => { freeQ = v; field(); show(); }) : chips(LISTS, listId, (v) => { listId = v; show(); }));
      const on = extra.querySelector('.on'); if (on?.previousSibling) extra.firstChild.scrollLeft = on.offsetLeft - b.clientWidth / 2 + on.offsetWidth / 2;
    };
    const show = async (enter = false) => {
      const my = ++req, ok = () => my === req; loadingMore = false; tabs.paint(tab); header(); top.classList.toggle('mine', tab === 'mine');
      foot.textContent = tab === 'free' ? 'Canciones enteras con licencia Creative Commons, vía Openverse. Menciona al autor si la licencia lo pide.' : tab === 'mine' ? '' : `Fragmentos de 30 s de Deezer${HAS_ITUNES ? ' e iTunes' : ''}, para uso personal. Para publicar sin riesgo de que te silencien el vídeo, usa «Sin copyright».`;
      if (tab === 'mine') return mine();
      if (IN_CLAUDE) { foot.textContent = ''; return say('Dentro de Claude no se puede buscar música en internet. Usa la versión de GitHub Pages o un audio tuyo en «Mis audios».'); }
      const key = cur(), hit = results.get(key), good = hit && Date.now() - hit.at < FRESH, search = key.startsWith('search:');
      const wantIt = search && HAS_ITUNES && !hit?.it; if (hit) render(hit.songs); if (good && !wantIt) return;
      if (!search) { if (!hit) say('Cargando…'); try { const r = tab === 'free' ? remember(key, await openverse(freeQ)) : await loadList(listId); if (ok()) r.songs.length ? render(r.songs) : say('Sin resultados.'); } catch (e) { if (ok() && !hit) fail(e); } return; }
      const q = query; let got = good ? hit : null, left = 0, err = null;
      if (!hit) { const g = guess(q); if (g.length) render(g); else if (!shown.length || !list.querySelector('.song')) say('Buscando…'); }
      const take = (r) => { // lo que encaja de lleno y ya se estaba viendo se queda arriba: así nada se mueve justo cuando ibas a tocarlo
        got = remember(key, got ? { songs: merge(got.songs, r.songs), more: got.more || r.more, n: got.n || r.n, it: got.it || r.it } : { ...r, songs: merge(guess(q, 3, true), r.songs) });
        if (ok()) got.songs.length ? render(got.songs) : say('Sin resultados.'); else if (!gone && query && tab === 'pop' && !results.has(cur())) { const g = guess(query); if (g.length) render(g); } // aún sin respuesta para lo último escrito: esto ya ayuda
      };
      const ask = (p) => { left++; p.then(take).catch((e) => (err = e)).finally(() => { if (--left || got || !ok()) return; if (shown.length) toast('El buscador no responde. Estas son canciones que ya conocía la app.', 3600); else fail(err); }); };
      if (!good) ask(deezerSearch(q));
      if (wantIt) { const it = () => itunes(q).then((songs) => ({ songs, more: false, it: true })); if (enter) ask(it()); else setTimeout(() => ok() && ask(it()), 550); } // iTunes limita las consultas por minuto: solo cuando dejas de escribir
    };
    const mine = () => {
      shown = []; const ms = [...S.media.values()].filter((m) => m.kind === 'audio'), st = state(b);
      list.replaceChildren(btn('Importar de Archivos', () => pickAudioFile(startAt, quick, () => openMusic(st)), 'wide', icon('file')),
        ...ms.map((m) => h('button', { class: 'it', onclick: () => { unlockAudio(); openFragment(m, { startAt, quick, back: () => openMusic(st) }); } }, h('div', { class: 'art' }, icon('music')), h('div', { class: 'tx' }, h('b', {}, m.meta?.title || m.name), h('span', {}, [m.meta?.artist, fmt(m.dur)].filter(Boolean).join(' · '))))),
        ms.length ? '' : note('MP3, M4A, WAV… Los audios que uses en el proyecto aparecerán aquí.'));
    };

    // Buscar mientras escribes: lo conocido sale al instante y la consulta se manda ya con la primera pulsación; si escribes
    // muy deprisa, como mucho una cada 130 ms (Deezer admite 50 cada 5 s)
    let typeT = 0, askAt = 0;
    function typed(enter) {
      clearTimeout(typeT); const v = inp.value.trim(); askAt = performance.now();
      if (tab === 'free') { if (v.length > 1 && (v !== freeQ || enter)) { freeQ = v; strip = ''; show(enter); } return; }
      if (v === query && !enter) return; query = v; b.scrollTop = 0; show(enter);
    }
    inp.addEventListener('input', () => {
      if (IN_CLAUDE) return; clearTimeout(typeT); const v = inp.value.trim(), known = results.has((tab === 'free' ? 'free:' : 'search:') + cleanT(v));
      if (tab === 'pop' && v && v !== query && !known) { const g = guess(v); if (g.length) { req++; render(g); } }
      const wait = !v || known ? 0 : tab === 'free' ? 450 : v.length < 2 ? 250 : askAt + 130 - performance.now();
      if (wait > 0) typeT = setTimeout(() => typed(false), wait); else typed(false);
    });

    // al llegar al final de la lista se pide la página siguiente
    const more = new IntersectionObserver(async ([e]) => {
      const key = cur(), r = results.get(key); if (!e.isIntersecting || loadingMore || filling || !r || !r.more || shown !== r.songs || tab === 'mine') return;
      loadingMore = true; const my = req;
      try {
        const x = tab === 'free' ? await openverse(freeQ, r.n + 1) : query ? await deezerSearch(query, r.n) : await deezer(LISTS.find((l) => l[0] === listId)[2] + '/tracks', LIST, r.n), n0 = r.songs.length, all = merge(r.songs, learn(x.songs));
        const v = { ...r, songs: all, more: x.more && all.length < 600, n: x.n }; results.set(key, v); if (my === req) append(all.slice(n0), all);
      } catch (err) { console.warn(err); }
      if (my === req) { loadingMore = false; more.unobserve(end); more.observe(end); }
    }, { root: b, rootMargin: '600px' });
    more.observe(end); off = () => { more.disconnect(); clearTimeout(typeT); req++; };
    show(); if (!IN_CLAUDE) fillLists(() => !gone);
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
