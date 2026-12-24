// Corrección de color con WebGL (Safari no admite ctx.filter en canvas 2D).
let gl = null, cv = null, prog = null, tex = null, U = {}, failed = false, scratch = null, last = null, lastKey = null; // last: la imagen que ya está en la gráfica

const VS = `attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;
// precisión alta: con la media, el iPhone calcula las coordenadas con 16 bits y las fotos grandes pierden definición al ponerles un filtro
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 uv;uniform sampler2D t;uniform vec2 px;
uniform float bri,con,sat,warm,tint,fade,gray,sep,vig,sh,hl,shp;
vec3 near(vec2 d,vec3 c){vec4 v=texture2D(t,uv+d);return v.a>.01?v.rgb/v.a:c;}
void main(){
 vec4 q=texture2D(t,uv);vec3 c=q.a>0.?q.rgb/q.a:q.rgb;
 if(shp>0.){vec3 n=near(vec2(0.,px.y),c)+near(vec2(0.,-px.y),c)+near(vec2(px.x,0.),c)+near(vec2(-px.x,0.),c);c+=shp*(c*4.-n)*.5;}
 c=c*(1.+bri*.55)+bri*.03;
 float l=dot(c,vec3(.2126,.7152,.0722));
 c+=sh*.35*pow(1.-clamp(l,0.,1.),2.);
 c+=hl*.30*pow(clamp(l,0.,1.),2.);
 c=(c-.5)*(1.+con*.85)+.5;
 l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.+sat);
 c.r+=warm*.09;c.g+=warm*.015-tint*.06;c.b-=warm*.09;
 vec3 s=vec3(dot(c,vec3(.393,.769,.189)),dot(c,vec3(.349,.686,.168)),dot(c,vec3(.272,.534,.131)));
 c=mix(c,s,sep);
 l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(c,vec3(l),gray);
 c=c*(1.-fade*.28)+fade*.13;
 float d=length((uv-.5)*vec2(1.25,1.));
 c*=1.-vig*.85*smoothstep(.32,.92,d);
 gl_FragColor=vec4(clamp(c,0.,1.)*q.a,q.a);
}`;

function init() {
  if (gl || failed) return gl;
  try {
    cv = document.createElement('canvas');
    gl = cv.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) throw new Error('sin WebGL');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    for (const n of ['t', 'px', 'bri', 'con', 'sat', 'warm', 'tint', 'fade', 'gray', 'sep', 'vig', 'sh', 'hl', 'shp']) U[n] = gl.getUniformLocation(prog, n);
    last = null; cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; });
  } catch (e) { console.warn('WebGL no disponible', e); failed = true; gl = null; }
  return gl;
}

export const ADJ_KEYS = ['bri', 'con', 'sat', 'warm', 'tint', 'sh', 'hl', 'fade', 'vig', 'shp', 'gray', 'sep'];
export function isNeutral(a) { for (const k of ADJ_KEYS) if (Math.abs(a[k] || 0) > 1e-3) return false; return true; }

// Devuelve un canvas con la imagen corregida, o null si no hay WebGL. `key` identifica lo que hay en `src`: si es lo mismo que la última vez
// (al mover un deslizador solo cambian los ajustes), no se vuelve a subir a la gráfica, que es lo que más tarda
export function grade(src, w, h, a, maxSide = 4096, opaque = false, key = null) {
  if (!init()) return null; const same = key != null && key === lastKey && src === last;
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !opaque); // conserva la transparencia de los PNG
  const r = Math.min(1, maxSide / Math.max(w, h)); w = Math.max(2, Math.round(w * r)); h = Math.max(2, Math.round(h * r));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h);
  if (!same) { last = null; try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); }
  catch (e) { // algunos navegadores no aceptan OffscreenCanvas como textura: se copia a un canvas normal
    try { scratch ||= document.createElement('canvas'); const sw = src.width || w, shh = src.height || h; if (scratch.width !== sw || scratch.height !== shh) { scratch.width = sw; scratch.height = shh; } scratch.getContext('2d').drawImage(src, 0, 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scratch); }
    catch (e2) { console.warn(e2); return null; }
  } last = src; lastKey = key; }
  gl.uniform1i(U.t, 0); gl.uniform2f(U.px, 1 / w, 1 / h);
  for (const k of ADJ_KEYS) gl.uniform1f(U[k], a[k] || 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return cv;
}
// en un rato libre se deja todo listo: el primer filtro sale al momento
export function warmGL() { if (gl || failed) return; const c = document.createElement('canvas'); c.width = c.height = 2; c.getContext('2d').fillRect(0, 0, 2, 2); grade(c, 2, 2, { sat: 0.1 }, 2, true); }
