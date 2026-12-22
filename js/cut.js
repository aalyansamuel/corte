// Quitar el fondo: la foto se recorta en el dispositivo y el resultado se guarda como una foto más, con transparencia.
import { S, toast, busy, touch, changed } from './core.js';
import { importBlob, warmImage, dropImage } from './media.js';

let worker = null, seq = 0, idle = 0; const jobs = new Map(), doing = new Map();
function hire() {
  if (worker) return worker;
  worker = new Worker(new URL('./cut.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { const j = jobs.get(data.id); if (!j) return; if (data.stage) return j.step(data); jobs.delete(data.id); data.error ? j.no(Object.assign(new Error(data.error), { detail: data.detail })) : j.ok(data.blob); };
  worker.onerror = (e) => { e.preventDefault?.(); const l = [...jobs.values()]; jobs.clear(); worker?.terminate(); worker = null; for (const j of l) j.no(new Error('gpu')); };
  return worker;
}
const aside = (bmp, step) => new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no, step }); hire().postMessage({ id, bmp }, [bmp]); });
async function here(bmp, step) { // sin hilo aparte: en la propia página (va igual de bien, pero mientras tanto responde peor)
  const { cut, reset, why } = await import('./cut.engine.js'); clearTimeout(idle);
  try { return await cut(bmp, step); } catch (e) { const w = why(e); if (w !== 'nada') reset(); throw Object.assign(new Error(w), { detail: e.message }); } finally { bmp.close?.(); idle = setTimeout(reset, 120e3); }
}
let alone = typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function';
async function cutOut(rec, step) {
  for (const m of S.media.values()) if (m.meta?.cutOf === rec.id) return m; // ya se había recortado
  if (!doing.has(rec.id)) doing.set(rec.id, (async () => {
    const copy = async () => { const b = await createImageBitmap(await warmImage(rec.id, 4096), { premultiplyAlpha: 'none' }); dropImage(rec.id, 4096); return b; }; let blob = null;
    if (!alone) try { blob = await aside(await copy(), step); } catch (e) { if (e.message !== 'gpu') throw e; console.warn('recorte en la página:', e.detail || e); }
    if (!blob) { blob = await here(await copy(), step); alone = true; }
    return importBlob(blob, { name: rec.name, kind: 'image', src: 'cut', meta: { cutOf: rec.id } });
  })().finally(() => doing.delete(rec.id)));
  return doing.get(rec.id);
}
const WHY = { nada: 'No encuentro un sujeto claro en esta foto', descarga: 'No se pudo descargar el recortador: comprueba la conexión', falta: 'Falta la carpeta «bg» en tu página: súbela junto al resto de archivos', gpu: 'Este dispositivo no puede quitar el fondo ahora. Cierra otras apps y prueba otra vez' };

// Quita o recupera el fondo del elemento elegido. Devuelve true si ha quedado sin fondo
export async function toggleCut(it) {
  const id = it.id, pid = S.project.id, find = () => S.project?.id === pid && [...S.project.main, ...S.project.ovl].find((x) => x.id === id);
  if (it.orig) { touch(); it.mid = it.orig; delete it.orig; changed(); return false; }
  const rec = S.media.get(it.mid); busy('Quitando el fondo…');
  try {
    const cut = await cutOut(rec, (m) => busy(m.stage === 'down' ? `Descargando el recortador · ${Math.round(m.p * 100)} % de 31 MB` : `Quitando el fondo · ${Math.round(m.p * 100)} %`));
    const now = find(); if (!now || now.mid !== rec.id) return false;
    await warmImage(cut.id); touch(); now.orig = rec.id; now.mid = cut.id; changed(); return true;
  } catch (e) { console.warn(e, e.detail || ''); toast(WHY[e.message] || WHY.gpu, 5000); return false; } finally { busy(null); }
}
