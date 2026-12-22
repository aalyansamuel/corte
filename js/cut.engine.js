// Quita el fondo de una foto sin salir del dispositivo. La red IS-Net (Xuebin Qin et al., Apache-2.0) se ejecuta en la GPU con
// WebGL2 y después se afinan los bordes a tamaño completo. Funciona en un hilo aparte (cut.worker.js) o, si no se puede, en la página.
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp isampler2D;\n';
const VS = '#version 300 es\nvoid main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}';
const take = (t, up, n) => `for(int i=0;i<${n};i++,x+=9){vec4 v=${up ? `textureLod(${t},vec3(uv,float(i)),0.)` : `texelFetch(${t},ivec3(q,i),0)`};
  s+=vec4(dot(v,vec4(texelFetch(w,ivec2(x,y),0))),dot(v,vec4(texelFetch(w,ivec2(x,y+1),0))),dot(v,vec4(texelFetch(w,ivec2(x,y+2),0))),dot(v,vec4(texelFetch(w,ivec2(x,y+3),0))));}`;
// convolución 3×3 (con dilatación), hasta dos entradas unidas —ampliadas si hace falta—, ReLU y suma residual
const conv = (ua, two, ub, relu, res) => HEAD + `uniform sampler2DArray a,b,c;uniform isampler2D w;uniform int na,nb,L,dil,st;uniform ivec2 sz;uniform vec4 S,B;out vec4 o;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 s=vec4(0.);int y=L*4;
 for(int k=0;k<9;k++){ivec2 q=p*st+(ivec2(k%3,k/3)-1)*dil;if(q.x<0||q.y<0||q.x>=sz.x||q.y>=sz.y)continue;
  vec2 uv=(vec2(q)+.5)/vec2(sz);int x=k;${take('a', ua, 'na')}${two ? take('b', ub, 'nb') : ''}}
 s=s*S+B;${relu ? 's=max(s,0.);' : ''}${res ? 's+=texelFetch(c,ivec3(p,L),0);' : ''}o=s;}`;
const POOL = HEAD + 'uniform sampler2DArray a;uniform int L;out vec4 o;void main(){ivec2 p=ivec2(gl_FragCoord.xy)*2;o=max(max(texelFetch(a,ivec3(p,L),0),texelFetch(a,ivec3(p+ivec2(1,0),L),0)),max(texelFetch(a,ivec3(p+ivec2(0,1),L),0),texelFetch(a,ivec3(p+1,L),0)));}';
const NORM = HEAD + 'uniform sampler2D a;uniform float m;out vec4 o;void main(){o=vec4(texelFetch(a,ivec2(gl_FragCoord.xy),0).rgb*m-.5,0.);}';
const PROB = HEAD + 'uniform sampler2DArray a;uniform vec2 sz;out vec4 o;void main(){o=vec4(1./(1.+exp(-textureLod(a,vec3(gl_FragCoord.xy/sz,0.),0.).r)));}';
const LAST = HEAD + `uniform sampler2D im,lo,co,fg,bk;uniform vec2 sz,ls;out vec4 o;
float soft(vec2 uv){vec2 p=uv*ls-.5,f=fract(p);p-=f;vec2 f2=f*f,f3=f2*f,w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(p-.5+w1/g0)/ls,h1=(p+1.5+w3/g1)/ls;
 return (texture(lo,h0).r*g0.x+texture(lo,vec2(h1.x,h0.y)).r*g1.x)*g0.y+(texture(lo,vec2(h0.x,h1.y)).r*g0.x+texture(lo,h1).r*g1.x)*g1.y;}
void main(){vec2 uv=vec2(gl_FragCoord.x,sz.y-gl_FragCoord.y)/sz;vec4 px=texelFetch(im,ivec2(gl_FragCoord.x,sz.y-gl_FragCoord.y),0);vec3 I=px.rgb;
 vec4 k=texture(co,uv);vec3 F=texture(fg,uv).rgb,B=texture(bk,uv).rgb,d=abs(F-B);
 float a=mix(soft(uv),clamp(dot(k.rgb,I)+k.a,0.,1.),smoothstep(.16,.4,max(d.r,max(d.g,d.b))));a=clamp((a-.1)/.83,0.,1.);
 vec3 c=a>.995?I:clamp(F+a*(I-a*F-(1.-a)*B),0.,1.);a*=px.a;o=vec4(c*a,a);}`;

let gl = null, cv = null, net = null, progs = {}, weights = [], ready = null, fbo = null;
const DOM = typeof document !== 'undefined'; let post = () => {}; // avisa del progreso
const paper = (w, h) => (DOM ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h));

// ---------- modelo: dos archivos de unos 15 MB que solo se descargan la primera vez ----------
// Son imágenes PNG en gris cuyos píxeles son los pesos de la red: se sirven en cualquier sitio y ya van comprimidas
async function pixels(blob, size) {
  const v = new DataView(await blob.arrayBuffer()), W = v.getUint32(16), idat = []; for (let p = 8; p < v.byteLength; ) { const n = v.getUint32(p); if (v.getUint32(p + 4) === 0x49444154) idat.push(new Uint8Array(v.buffer, p + 8, n)); p += n + 12; }
  const d = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()), out = new Uint8Array(Math.ceil(size / W) * W);
  for (let y = 0, i = 0; i < size; y++, i += W) out.set(d.subarray(y * (W + 1) + 1, (y + 1) * (W + 1)), i); return out.buffer;
}
const STORE = 'corte-modelo-1'; // si algún día cambia el modelo, hay que cambiar también este nombre
const ask = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(r.status === 404 ? 'falta' : 'descarga'); return r; };
async function bytes(url, total, tick) {
  let store = null, res = null;
  try { store = await caches.open(STORE); res = await store.match(url); } catch {}
  const cached = !!res; if (!res) res = await ask(url);
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; tick(value.length, cached); }
  if (n !== total) { try { await store?.delete(url); } catch {} throw new Error('descarga'); }
  const blob = new Blob(parts); if (store && !cached) store.put(url, new Response(blob, { headers: { 'content-type': 'image/png' } })).catch(() => {});
  return blob;
}
async function load() {
  // primero, si este dispositivo puede: no se descarga nada en balde
  cv = paper(16, 16); gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl || !['EXT_color_buffer_float', 'EXT_color_buffer_half_float'].map((x) => gl.getExtension(x)).some(Boolean)) throw new Error('gpu');
  const at = (f) => new URL('../bg/' + f, import.meta.url).href; let map = null, store = null;
  try { store = await caches.open(STORE); map = await store.match(at('net.json')); } catch {}
  if (!map) { map = await ask(at('net.json')); store?.put(at('net.json'), map.clone()).catch(() => {}); } net = await map.json();
  const sum = net.zip[0] + net.zip[1]; let got = 0;
  const tick = (n, cached) => { got += n; if (!cached) post({ stage: 'down', p: got / sum }); };
  const raw = await Promise.all(['1.png', '2.png'].map(async (f, i) => pixels(await bytes(at(f), net.zip[i], tick), net.raw[i])));
  fbo = gl.createFramebuffer(); gl.bindVertexArray(gl.createVertexArray()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  // pesos: enteros de 6 bits, una textura por capa; escala y sesgo, por canal de salida
  const sb = new Float32Array(raw[0], 0, net.sb); let at0 = net.sb * 4, s = 0, k = 0;
  for (const op of net.ops) {
    if (op[0] !== 'c') continue; if (k === net.cut) at0 = 0; const w = 9 * op[3], h = 4 * op[4];
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); near(gl.TEXTURE_2D); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8I, w, h, 0, gl.RGBA_INTEGER, gl.BYTE, new Int8Array(raw[k < net.cut ? 0 : 1], at0, w * h * 4));
    weights.push({ t, S: sb.subarray(s, s + h), B: sb.subarray(s + h, s + 2 * h) }); at0 += w * h * 4; s += 2 * h; k++;
  }
}
const near = (t, f = gl.NEAREST) => { gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(t, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(t, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
function use(key, src) {
  let p = progs[key];
  if (!p) {
    const id = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, src()]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(id, o); }
    gl.linkProgram(id); if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('gpu ' + gl.getProgramInfoLog(id));
    p = progs[key] = { id, u: {} }; const n = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(id, i); p.u[a.name] = gl.getUniformLocation(id, a.name); }
  }
  gl.useProgram(p.id); return p.u;
}
const bind = (unit, target, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); gl.uniform1i(loc, unit); };
const flushed = () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return new Promise((ok, no) => { const go = () => { if (gl.isContextLost()) return no(new Error('gpu')); const s = gl.clientWaitSync(f, 0, 0); if (s === gl.TIMEOUT_EXPIRED) setTimeout(go, 3); else { gl.deleteSync(f); ok(); } }; go(); }); };

// ---------- red ----------
const N = 1024;
async function probability(src, m, w, h) {
  const pool = new Map(), T = [], AR = gl.TEXTURE_2D_ARRAY;
  const get = (tw, th, n) => {
    const key = tw + '_' + th + '_' + n, free = pool.get(key) || (pool.set(key, []), pool.get(key)); if (free.length) return free.pop();
    const t = gl.createTexture(); gl.bindTexture(AR, t); near(AR, gl.LINEAR); gl.texStorage3D(AR, 1, gl.RGBA16F, tw, th, n); return { t, w: tw, h: th, n, key };
  };
  const draw = (o, L) => { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, o.t, 0, L); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const last = {}; net.ops.forEach((op, i) => { if (op[0] === 'p') last[op[1]] = i; else { for (const [t] of op[1]) last[t] = i; if (op[9] >= 0) last[op[9]] = i; } });
  const cost = net.ops.map((op) => (op[0] === 'p' ? op[4] ** 2 * op[3] / 4 : op[5] ** 2 * op[3] * op[4] * 9)), all = cost.reduce((a, b) => a + b, 0); let done = 0, chunk = 0;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.activeTexture(gl.TEXTURE0); gl.disable(gl.BLEND);
  const st = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, st); near(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
  T[0] = get(N, N, 1); let u = use('norm', () => NORM); bind(0, gl.TEXTURE_2D, st, u.a); gl.uniform1f(u.m, m); gl.viewport(0, 0, N, N); draw(T[0], 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('gpu');
  let k = 0;
  for (let i = 0; i < net.ops.length; i++) {
    const op = net.ops[i], id = op[2];
    if (op[0] === 'p') {
      const a = T[op[1]], s = a.w >> 1, o = (T[id] = get(s, s, a.n)); u = use('pool', () => POOL); bind(0, AR, a.t, u.a); gl.viewport(0, 0, s, s);
      for (let L = 0; L < o.n; L++) { gl.uniform1i(u.L, L); draw(o, L); }
    } else {
      const [, ins, , , no, size, dil, stp, relu, res] = op, a = T[ins[0][0]], b = ins[1] && T[ins[1][0]], W = weights[k++], o = (T[id] = get(size, size, no)), key = 'c' + ins.map((q) => q[1]).join('') + relu + (res >= 0 ? 'r' : '');
      u = use(key, () => conv(ins[0][1], !!b, b && ins[1][1], relu, res >= 0)); bind(0, AR, a.t, u.a); gl.uniform1i(u.na, a.n); if (b) { bind(1, AR, b.t, u.b); gl.uniform1i(u.nb, b.n); } if (res >= 0) bind(2, AR, T[res].t, u.c); bind(3, gl.TEXTURE_2D, W.t, u.w);
      gl.uniform1i(u.dil, dil); gl.uniform1i(u.st, stp); gl.uniform2i(u.sz, size * stp, size * stp); gl.viewport(0, 0, size, size);
      for (let L = 0; L < no; L++) { gl.uniform1i(u.L, L); gl.uniform4fv(u.S, W.S, L * 4, 4); gl.uniform4fv(u.B, W.B, L * 4, 4); draw(o, L); }
    }
    for (const t in last) if (last[t] === i && +t !== net.out) { const q = T[t]; pool.get(q.key).push(q); T[t] = null; delete last[t]; }
    done += cost[i]; chunk += cost[i]; if (chunk > all / 28) { chunk = 0; await flushed(); post({ stage: 'work', p: (done / all) * 0.9 }); }
  }
  const o8 = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o8); near(gl.TEXTURE_2D); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o8, 0); u = use('prob', () => PROB); bind(1, AR, T[net.out].t, u.a); gl.uniform2f(u.sz, w, h); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  await flushed(); const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(o8); gl.deleteTexture(st); for (const t of T) if (t) gl.deleteTexture(t.t); for (const l of pool.values()) for (const t of l) gl.deleteTexture(t.t);
  if (gl.isContextLost()) throw new Error('gpu');
  const p = new Float32Array(w * h); for (let i = 0; i < p.length; i++) p[i] = px[i * 4] / 255; return p;
}

// ---------- bordes ----------
// media en una ventana cuadrada, en tiempo constante por píxel
function box(x, w, h, r, out = new Float32Array(w * h)) {
  const t = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) { const o = y * w, e = o + w - 1; let s = x[o] * (r + 1); for (let i = 0; i < r; i++) s += x[Math.min(e, o + i)]; for (let i = 0; i < w; i++) { s += x[Math.min(e, o + i + r)]; if (i > 0) s -= x[Math.max(o, o + i - r - 1)]; else s -= x[o]; t[o + i] = s * k; } }
  const c = new Float32Array(w); for (let i = 0; i < w; i++) c[i] = t[i] * r; for (let j = 0; j < r; j++) { const o = Math.min(h - 1, j) * w; for (let i = 0; i < w; i++) c[i] += t[o + i]; }
  for (let y = 0; y < h; y++) { const a = Math.min(h - 1, y + r) * w, b = Math.max(0, y - r - 1) * w, o = y * w; for (let i = 0; i < w; i++) { c[i] += t[a + i] - (y > 0 ? t[b + i] : 0); out[o + i] = c[i] * k; } }
  return out;
}
// filtro guiado por el color de la foto: la máscara se pega a los contornos reales. Devuelve 4 coeficientes por píxel
function guided(I, p, w, h, r, eps) {
  const n = w * h, m = I.map((c) => box(c, w, h, r)), mp = box(p, w, h, r), t = new Float32Array(n);
  const mul = (a, b, ma, mb) => { for (let i = 0; i < n; i++) t[i] = a[i] * b[i]; const o = box(t, w, h, r); for (let i = 0; i < n; i++) o[i] -= ma[i] * mb[i]; return o; };
  const cv3 = I.map((c, i) => mul(c, p, m[i], mp)), [R, G, B] = I, rr = mul(R, R, m[0], m[0]), rg = mul(R, G, m[0], m[1]), rb = mul(R, B, m[0], m[2]), gg = mul(G, G, m[1], m[1]), gb = mul(G, B, m[1], m[2]), bb = mul(B, B, m[2], m[2]);
  const A = [0, 1, 2, 3].map(() => new Float32Array(n));
  for (let i = 0; i < n; i++) {
    const a = rr[i] + eps, b = rg[i], c = rb[i], d = gg[i] + eps, e = gb[i], f = bb[i] + eps, c0 = d * f - e * e, c1 = c * e - b * f, c2 = b * e - c * d, k = 1 / (a * c0 + b * c1 + c * c2), x = cv3[0][i], y = cv3[1][i], z = cv3[2][i];
    const ar = (c0 * x + c1 * y + c2 * z) * k, ag = (c1 * x + (a * f - c * c) * y + (b * c - a * e) * z) * k, ab = (c2 * x + (b * c - a * e) * y + (a * d - b * b) * z) * k;
    A[0][i] = ar; A[1][i] = ag; A[2][i] = ab; A[3][i] = mp[i] - ar * m[0][i] - ag * m[1][i] - ab * m[2][i];
  }
  const out = new Float32Array(n * 4); A.forEach((c, j) => { const s = box(c, w, h, r); for (let i = 0; i < n; i++) out[i * 4 + j] = s[i]; }); return out;
}
// color medio del sujeto y del fondo alrededor de cada punto: sirve para quitar del borde el tinte del fondo antiguo
function around(I, a, w, h) {
  const n = w * h, ss = (x) => { const t = Math.min(1, Math.max(0, (x - 0.8) / 0.18)); return t * t * (3 - 2 * t); }, out = [0, 1].map(() => new Uint8Array(n * 4)), f = [a.map(ss), a.map((x) => ss(1 - x))], t = new Float32Array(n);
  f.forEach((g, s) => {
    const sum = [0, 1, 2].map(() => new Float32Array(n)), wt = new Float32Array(n);
    for (const r of [4, 12, 36]) {
      const q = Math.min(r, (Math.min(w, h) >> 1) - 1), d = box(g, w, h, q), u = new Float32Array(n); for (let i = 0; i < n; i++) { u[i] = (1 - wt[i]) * Math.min(1, d[i] * 20); wt[i] += u[i]; }
      I.forEach((c, j) => { for (let i = 0; i < n; i++) t[i] = c[i] * g[i]; const b = box(t, w, h, q); for (let i = 0; i < n; i++) sum[j][i] += (u[i] * b[i]) / (d[i] + 1e-5); });
    }
    for (let i = 0; i < n; i++) { const k = 255 / (wt[i] + 1e-5); for (let j = 0; j < 3; j++) out[s][i * 4 + j] = Math.min(255, sum[j][i] * k); out[s][i * 4 + 3] = 255; }
  }); return out;
}
const planes = (d, n) => { const o = [0, 1, 2].map(() => new Float32Array(n)); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) o[j][i] = d[i * 4 + j] / 255; return o; };
const small = (bmp, w, h) => { const c = paper(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h); return { c, d: x.getImageData(0, 0, w, h).data }; };

// recibe un ImageBitmap y devuelve un PNG con transparencia del mismo tamaño. Errores: «nada» (no hay sujeto), «descarga», «falta» (no está la carpeta bg) o «gpu»
export async function cut(bmp, tell) {
  post = tell; await (ready ||= load().catch((e) => { ready = null; throw e; }));
  const W = bmp.width, H = bmp.height, k = Math.min(1, N / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)); post({ stage: 'work', p: 0 });
  const sq = small(bmp, N, N); let mx = 1; for (let i = 0; i < sq.d.length; i += 4) mx = Math.max(mx, sq.d[i], sq.d[i + 1], sq.d[i + 2]);
  const p = await probability(sq.c, 255 / mx, w, h); let lo = 1, hi = 0, area = 0; for (const v of p) { if (v < lo) lo = v; if (v > hi) hi = v; if (v > 0.5) area++; }
  if (hi < 0.5 || area < w * h * 0.002) throw new Error('nada'); for (let i = 0; i < p.length; i++) p[i] = (p[i] - lo) / (hi - lo);
  const mid = small(bmp, w, h), I = planes(mid.d, w * h), co = guided(I, p, w, h, 4, 5e-4); post({ stage: 'work', p: 0.95 });
  const w2 = Math.max(8, w >> 1), h2 = Math.max(8, h >> 1), low = small(bmp, w2, h2), a2 = new Float32Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) a2[y * w2 + x] = p[Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)];
  const [F, B] = around(planes(low.d, w2 * h2), a2, w2, h2), p8 = new Uint8Array(w * h); for (let i = 0; i < p8.length; i++) p8[i] = p[i] * 255 + 0.5;
  // resultado a tamaño completo
  cv.width = W; cv.height = H; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); const u = use('last', () => LAST), tx = [];
  const tex = (unit, loc, f, up) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); near(gl.TEXTURE_2D, f); up(); gl.uniform1i(loc, unit); tx.push(t); }, T2 = gl.TEXTURE_2D, U8 = gl.UNSIGNED_BYTE;
  tex(0, u.im, gl.NEAREST, () => gl.texImage2D(T2, 0, gl.RGBA8, gl.RGBA, U8, bmp)); tex(1, u.lo, gl.LINEAR, () => gl.texImage2D(T2, 0, gl.R8, w, h, 0, gl.RED, U8, p8)); tex(2, u.co, gl.LINEAR, () => gl.texImage2D(T2, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, co));
  tex(3, u.fg, gl.LINEAR, () => gl.texImage2D(T2, 0, gl.RGBA8, w2, h2, 0, gl.RGBA, U8, F)); tex(4, u.bk, gl.LINEAR, () => gl.texImage2D(T2, 0, gl.RGBA8, w2, h2, 0, gl.RGBA, U8, B));
  gl.uniform2f(u.sz, W, H); gl.uniform2f(u.ls, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); if (gl.isContextLost()) throw new Error('gpu');
  const blob = await (DOM ? new Promise((r) => cv.toBlob(r, 'image/png')) : cv.convertToBlob({ type: 'image/png' })); if (!blob) throw new Error('gpu'); for (const t of tx) gl.deleteTexture(t); cv.width = cv.height = 16; return blob;
}
// si algo falla en la GPU se empieza de cero la próxima vez; tras un par de minutos sin usarlo, también, para liberar memoria
export const reset = () => { try { gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} gl = cv = net = ready = fbo = null; progs = {}; weights = []; };
export const why = (e) => /^(nada|descarga|falta|gpu)/.exec(e?.message)?.[0] || (e instanceof TypeError ? 'descarga' : 'gpu');
