// Hilo aparte para abrir archivos (scan.js): el editor sigue fluido mientras tanto.
import * as scan from './scan.js';
const bulky = (o, out = []) => { // lo que pesa se entrega sin copiarlo
  if (o instanceof ArrayBuffer || (typeof ImageBitmap !== 'undefined' && o instanceof ImageBitmap)) out.push(o); else if (ArrayBuffer.isView(o)) out.push(o.buffer); else if (Array.isArray(o)) for (const x of o) bulky(x, out); else if (o && o.constructor === Object) for (const x of Object.values(o)) bulky(x, out); return out;
};
const post = (m) => self.postMessage(m, bulky(m));
self.onmessage = async ({ data: { id, fn, args } }) => {
  try { post({ id, out: await scan[fn](...args, (part) => post({ id, part })) }); }
  catch (e) { self.postMessage({ id, error: String(e?.message || e), alone: !scan.ready() && fn !== 'photo' && fn !== 'locate' }); } // alone: aquí no ha cargado la librería; que lo haga la página
};
