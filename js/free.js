// Canciones enteras que se pueden usar en vídeos. Las elegidas vienen con la app (catalog.js) y salen al instante, también al buscar;
// si no bastan, se pregunta además a Wikimedia Commons (archivo de Free Music Archive y Kevin MacLeod) y a Openverse (Jamendo).
import { S, idle } from './core.js';
import { songs, names, TOP, STYLES } from './catalog.js';
import { cleanT } from './songs.js';

// ---------- las que vienen con la app ----------
const WORDS = { t: 'trap phonk drill gym', r: 'rap hip hop hiphop', p: 'pop', d: 'dance house techno edm electronica fiesta', l: 'lofi lo fi chill relax tranquila estudiar', f: 'r b rnb funk soul disco', k: 'rock metal punk guitarra', n: 'latino latina latin espanol cumbia salsa bossa reggae',
  m: 'memes gracioso graciosa divertida comedia humor viral virales tiktok', c: 'cine epica epico epic trailer cinematic accion pelicula', e: 'triste emotiva sad piano ambiente calma amor', a: 'acustica acoustic guitarra folk country', s: 'synthwave retro noche 80s ochenta', j: 'jazz lounge blues', q: 'clasica clasico classical violin orquesta piano', x: 'navidad navidena christmas villancico' };
let all = null, by = null;
export const library = () => { if (!all) { all = songs(); by = new Map(all.map((s) => [s.id, s])); for (const s of all) { s._t = cleanT(s.title); s._a = cleanT(s.artist); s._k = ' ' + s._t + ' ' + s._a; s._w = ' ' + [...s.st].map((c) => WORDS[c]).join(' '); } } return all; };
const lists = new Map();
export function ofStyle(id) { // primero las que son sobre todo de ese estilo
  if (!lists.has(id)) { const l = library(); lists.set(id, id === 'top' ? TOP.map((i) => l[i]) : l.filter((s) => s.st.includes(id)).sort((a, b) => (b.st[0] === id) - (a.st[0] === id))); }
  return lists.get(id);
}
export function find(q, max = 90) { // por título, autor o estilo, de más a menos parecido
  const w = cleanT(q).split(' ').filter(Boolean), Q = w.join(' '), out = []; if (!w.length) return out;
  library().forEach((s, i) => { let n = 0; for (const x of w) if (s._k.includes(' ' + x)) n += 3; else if (x.length > 2 && s._k.includes(x)) n += 2; else if (x.length > 2 && s._w.includes(' ' + x)) n++; else return; out.push([n * 1e4 + (s._t.startsWith(Q) ? 6e3 : 0) + (s._a.startsWith(Q) ? 8e3 : 0) - i, s]); });
  return out.sort((a, b) => b[0] - a[0]).slice(0, max).map((x) => x[1]);
}
const noel = [11, 0].includes(new Date().getMonth()); // en diciembre y enero, la Navidad va delante
export const styles = noel ? [STYLES[0], STYLES.at(-1), ...STYLES.slice(1, -1)] : STYLES;

// ---------- buscadores ----------
// Lo que contestan vale varios días: sale al momento y no gasta las consultas que Openverse da sin cuenta
const KEEP = 'corte-libre', LIFE = 7 * 86400e3; let mem = null;
function memory() { try { mem ||= JSON.parse(localStorage.getItem(KEEP)); } catch {} if (mem?.v !== 1) mem = { v: 1, q: {} }; return mem.q; }
const pack = (s) => [s.id, s.title, s.artist, s.len, s.license, s.preview, s.thumb || ''], unpack = ([id, title, artist, len, license, preview, thumb]) => by.get(id) || { id, src: 'free', title, artist, len, license, preview, thumb, art: thumb };
async function ask(key, get) {
  library(); const q = memory(), old = q[key]; if (old && Date.now() - old.at < LIFE) return { more: old.more, songs: old.l.map(unpack) };
  try { const r = await get(); delete q[key]; q[key] = { at: Date.now(), more: r.more, l: r.songs.map(pack) }; const k = Object.keys(q); while (k.length > 45) delete q[k.shift()]; idle(() => { try { localStorage.setItem(KEEP, JSON.stringify(mem)); } catch {} }, 4000); return { more: r.more, songs: r.songs.map((s) => by.get(s.id) || s) }; }
  catch (e) { if (old) return { more: old.more, songs: old.l.map(unpack) }; throw e; } // sin respuesta: mejor lo de la semana pasada que nada
}
const json = async (url) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 9000); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return await r.json(); } finally { clearTimeout(t); } };
let restUntil = 0; // Openverse pide parar: se le deja descansar y se sigue con lo demás
export const openverse = (q, page = 1) => ask(`o:${cleanT(q)}:${page}`, async () => { // sin cuenta da como máximo 20 por página
  if (Date.now() < restUntil) throw new Error('Openverse descansa');
  const url = `https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=20&page=${page}&category=music`; let j;
  try { j = await json(url + '&license_type=modification').catch((e) => { if (e.status !== 400) throw e; return json(url); }); } catch (e) { if (e.status === 429) restUntil = Date.now() + 30 * 60e3; throw e; } // solo licencias que dejan ponerla en un vídeo: las «sin obra derivada» (ND), no
  const l = j.results || []; return { more: l.length >= 20 && page < 12, songs: l.filter((x) => x.url && !/nd/i.test(x.license || '') && x.duration > 45e3).map((x) => ({ id: 'ov' + x.id, src: 'free', title: x.title || 'Sin título', artist: x.creator || '', thumb: x.thumbnail || '', art: x.thumbnail || '', preview: x.url, len: x.duration / 1000, license: licence(x.license, x.license_version) })) };
});
const licence = (l = '', v = '') => (/^(cc0|pdm)$/i.test(l) ? (l.toLowerCase() === 'cc0' ? 'CC0' : 'Dominio público') : `CC ${l.toUpperCase()} ${v || ''}`.trim());
const plain = (t = '') => t.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const wiki = async (q, from) => { // archivos de sonido de Commons que vienen de `from`
  const p = { action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `filetype:audio filesize:>700 ${q} insource:"${from}"`, gsrnamespace: 6, gsrlimit: 40, prop: 'videoinfo', viprop: 'url|size|mime|derivatives|extmetadata', viextmetadatafilter: 'LicenseShortName|Artist' };
  const j = await json('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams(p)); return Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
};
export const commons = (q) => ask('c:' + cleanT(q), async () => {
  const w = cleanT(q), r = await Promise.allSettled([wiki(w, 'freemusicarchive.org'), wiki(w, 'incompetech')]); if (r.every((x) => x.status === 'rejected')) throw r[0].reason;
  return { more: false, songs: r.flatMap((x) => x.value || []).map((g) => {
    const v = g.videoinfo?.[0], m = v?.extmetadata || {}, file = g.title.slice(5), lic = m.LicenseShortName?.value || '', mp3 = v?.mime === 'audio/mpeg' ? v.url : v?.derivatives?.find((d) => /\.mp3$/.test(d.src))?.src;
    if (!mp3 || !(v.duration > 45 && v.duration < 900) || !/^(CC BY|CC0|Public domain)/i.test(lic)) return null; const [title, who] = names(file);
    return { id: 'wm' + file, src: 'free', title, artist: who || plain(m.Artist?.value).slice(0, 60), len: v.duration, license: lic.replace('Public domain', 'Dominio público'), preview: mp3 };
  }).filter(Boolean) };
});

// ---------- portada ----------
// Estas canciones no traen: cada una lleva la suya, siempre la misma, con el color de su estilo
const HUE = { t: 350, r: 268, p: 326, d: 196, l: 250, f: 26, k: 8, n: 44, m: 52, c: 212, e: 230, a: 142, s: 300, j: 22, q: 38, x: 356 };
function tint(s) { let n = 7; for (const c of s.title + s.artist) n = (n * 31 + c.charCodeAt(0)) >>> 0; const h = (HUE[s.st?.[0]] ?? n % 360) + (n % 41) - 20; return [`hsl(${h},58%,62%)`, `hsl(${h + 36},52%,30%)`, 110 + (n % 80)]; }
export const paper = (s) => { const [a, b, g] = tint(s); return `linear-gradient(${g}deg,${a},${b})`; };
export function drawCover(s, side = 600) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), [a, b, g] = tint(s), r = ((g - 90) * Math.PI) / 180, k = side / 2, dx = Math.cos(r) * k, dy = Math.sin(r) * k; c.width = c.height = side;
  const f = x.createLinearGradient(k - dx, k - dy, k + dx, k + dy); f.addColorStop(0, a); f.addColorStop(1, b); x.fillStyle = f; x.fillRect(0, 0, side, side);
  x.translate(side * 0.27, side * 0.27); x.scale(side * 0.0192, side * 0.0192); x.strokeStyle = '#fff'; x.lineWidth = 1.7; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D('M9 18V6l11-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM20 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z'));
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
}

// ---------- créditos ----------
// De las canciones del proyecto cuya licencia pide nombrar al autor
export function credits(p = S.project) {
  const l = new Map(); for (const a of p?.aud || []) { const m = S.media.get(a.mid), x = m?.meta; if (/^CC BY/.test(x?.license || '')) l.set(m.id, `«${x.title}»${x.artist ? ', de ' + x.artist : ''} (${x.license})`); }
  return [...l.values()];
}
