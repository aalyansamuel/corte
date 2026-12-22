// Hilo aparte para quitar fondos: el editor sigue fluido mientras tanto. Las fotos se atienden de una en una.
import { cut, reset, why } from './cut.engine.js';
let line = Promise.resolve(), idle = 0; const post = (m) => self.postMessage(m);
self.onmessage = ({ data: { id, bmp } }) => { line = line.then(async () => {
  clearTimeout(idle); try { post({ id, blob: await cut(bmp, (m) => post({ id, ...m })) }); } catch (e) { const w = why(e); if (w !== 'nada') reset(); post({ id, error: w, detail: String(e.message) }); }
  bmp.close?.(); idle = setTimeout(reset, 120e3);
}); };
