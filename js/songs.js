// Tus canciones: archivos tuyos, enteros. Se quedan en el dispositivo para usarlos en cualquier proyecto y salen también al buscar.
import { base, uid, sleep } from './core.js';
import { work, importBlob, getAudioBuffer } from './media.js';
import { decode } from './sound.js';

export const cleanT = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const norm = (s) => cleanT((s || '').replace(/\(.*?\)|\[.*?\]|\s(feat|ft)\..*$/gi, ''));
export const keyOf = (s) => (s._id ||= norm(s.title) + '|' + norm(s.artist).split(' ')[0]);

const box = base('corte-canciones', 1, (d) => { d.createObjectStore('song', { keyPath: 'id' }); d.createObjectStore('file'); });
export const mine = new Map(); let loadP = null;
const admit = (s) => { for (const k of Object.keys(s)) if (k[0] === '_' && k !== '_file') delete s[k]; s.src = 'mine'; s.len = s.dur; s._t = cleanT(s.title); s._a = cleanT(s.artist); s._k = ' ' + s._t + ' ' + s._a; mine.set(s.id, s); return s; };
export const loadMine = () => (loadP ||= box.all('song').then((l) => l.sort((a, b) => a.at - b.at).forEach(admit)).catch((e) => { console.warn(e); loadP = null; }));
export const listMine = () => [...mine.values()].reverse(); // las últimas añadidas, primero
// ¿tienes entera esta canción de internet?
export function owned(o) {
  if (o.src === 'mine' || !mine.size) return null; const k = keyOf(o), [t, a] = k.split('|');
  for (const s of mine.values()) { const q = keyOf(s); if (q === k || q === t + '|' || (s.loose && norm(s.artist) === t && norm(s.title).split(' ')[0] === a)) return s; } return null;
}
// de «03. Artista - Título (Official Video).mp3» a sus datos
export function fromName(f) {
  const s = f.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s*[([][^)\]]*(official|oficial|audio|v[ií]deo|lyrics?|letra|visuali[sz]er|\bh[dq]\b|\b4k\b|kbps|mp3)[^)\]]*[)\]]/gi, '').replace(/^\s*\d{1,3}\s*[.)-]\s*/, '').replace(/\s+/g, ' ').trim(), m = s.split(/\s+[-–—]\s+/);
  return m.length > 1 ? { artist: m[0], title: m.slice(1).join(' - ') } : { artist: '', title: s || 'Canción' };
}
const LONG = 20 * 60;
const VIDEO = (f) => /^video\//.test(f.type) || (!/^audio\//.test(f.type) && /\.(mov|mp4|m4v|webm)$/i.test(f.name || ''));
// Guarda un archivo de música (o el sonido de un vídeo). `known`: título, artista y portada, si ya se saben
export async function keepSong(f, known = null) {
  await loadMine(); let file = f; const name = f.name || '';
  if (VIDEO(f)) file = new Blob([await work('soundOnly', [f])], { type: 'audio/mp4' });
  const g = await work('tags', [file]).catch(() => null), n = fromName(name); let dur = g?.dur; if (!(dur > 0)) dur = (await decode(await file.arrayBuffer())).duration;
  if (dur > LONG) throw new Error('larga'); // descodificada no cabría en la memoria del móvil
  const again = [...mine.values()].find((s) => s.size === f.size && Math.abs(s.dur - dur) < 0.05), said = known?.title ? known : g?.title ? g : n;
  if (again && !known) return again;
  const art = known?.art || g?.cover, pics = art ? await work('covers', [art]).catch(async () => ({ thumb: '', big: await art.arrayBuffer() })) : null;
  const s = { ...(again || { id: 'c' + uid(), at: Date.now() }), title: said.title, artist: said.artist || (said === g ? n.artist : ''), dur, size: f.size, type: file.type || 'audio/mpeg', thumb: pics?.thumb || again?.thumb || '', loose: !known && !g?.title }; // loose: los datos salen del nombre del archivo y pueden estar al revés
  try {
    if (!again) try { await box.put('file', file, s.id); } catch { await box.put('file', await file.arrayBuffer(), s.id); }
    if (pics) await box.put('file', pics.big, s.id + ':art'); await box.put('song', plain(s)); navigator.storage?.persist?.().catch?.(() => {});
  } catch (e) { console.warn('canción no guardada', e); s._file = file; } // sin sitio para guardarla: vale mientras la app esté abierta
  return admit(s);
}
const plain = (s) => Object.fromEntries(Object.entries(s).filter(([k]) => k[0] !== '_' && k !== 'preview'));
export async function songFile(s) { const f = s._file || (await box.get('file', s.id)); if (!f) throw new Error('la canción ya no está'); return f instanceof ArrayBuffer ? new Blob([f], { type: s.type }) : f; }
export async function dropSong(s) { mine.delete(s.id); if (s.preview) URL.revokeObjectURL(s.preview); for (const [st, k] of [['song', s.id], ['file', s.id], ['file', s.id + ':art']]) await box.del(st, k).catch(() => {}); }
export async function nameSong(s, title, artist) { Object.assign(s, { title, artist, loose: false }); admit(s); await box.put('song', plain(s)); }
// la canción como archivo del proyecto: siempre el mismo, aunque se use en varios
export async function useSong(s) {
  const pic = await box.get('file', s.id + ':art').catch(() => null), art = pic && (await importBlob(new Blob([pic], { type: 'image/jpeg' }), { id: 'p-' + s.id, name: 'Portada', kind: 'image', src: 'art' }).catch(() => null));
  return importBlob(await songFile(s), { id: 'm-' + s.id, name: [s.title, s.artist].filter(Boolean).join(' · '), kind: 'audio', src: 'mine', meta: { title: s.title, artist: s.artist, artMid: art?.id || null } });
}

// ---------- de la muestra de 30 s a la canción entera ----------
export function pickSongs(multiple = true) { const f = document.getElementById('fAudio'); return new Promise((res) => { f.value = ''; f.multiple = multiple; f.onchange = () => res([...f.files]); f.oncancel = () => res([]); f.click(); }); }
async function mono(ab, rate) { // en mono y con pocas muestras, por partes para no trabar la pantalla
  const L = ab.getChannelData(0), R = ab.getChannelData(ab.numberOfChannels > 1 ? 1 : 0), k = ab.sampleRate / rate, n = Math.floor(L.length / k), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; const a = Math.floor(i * k), b = Math.floor((i + 1) * k); for (let j = a; j < b; j++) s += L[j] + R[j]; out[i] = s / (b - a); if (i % 160000 === 159999) await sleep(0); } return out;
}
// En qué segundo de `full` empieza `part`, o null si no es la misma canción
export async function findPart(part, full) {
  const [a, b] = await Promise.all([getAudioBuffer(part), getAudioBuffer(full)]); if (!a || !b) return null;
  const A = await mono(a, 8000), B = await mono(b, 8000), r = await work('locate', [A, B, 8000], null, [A.buffer, B.buffer]).catch(() => null); return r ? r.at : null;
}
