// The signature view: iron filings on a sheet of paper.
// Left to right the sheet runs from the spacecraft upstream to Earth and the start of the magnetotail.
// Outside the boundary every filing lies along the MEASURED interplanetary field, at the minute that wind reaches Earth.
// The boundary is Shue et al. (1998). Inside it the filings follow a dipole plus an image dipole and a simple tail (illustration).
import { shue } from './features.js';

const NEAR = 13, TAIL = 18, HALF = 10.2, TAU = 60, SLOTS = 80;    // Earth radii, minutes, texture width
const COL = { paper: [0.925, 0.933, 0.921], ink: [0.1, 0.125, 0.135], red: [0.82, 0.12, 0.07] };

const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform mat4 VP; uniform vec4 shp; // r0, alpha, dipole tilt, time
uniform vec3 ext;                  // upstream length on sheet, tail length, half height
uniform sampler2D wind;
const float PI = 3.14159265;
vec4 windAt(float tau){ float u = clamp((tau + 15.0) / 75.0, 0.0, 1.0) * ${SLOTS - 1}.0; float i = floor(u);
  return mix(texelFetch(wind, ivec2(int(i),0), 0), texelFetch(wind, ivec2(min(int(i)+1,${SLOTS - 1}),0), 0), u - i); }
float rmp(float c){ return shp.x * pow(2.0 / max(1.0 + c, 0.02), shp.y); }
// height of the boundary above the Sun-Earth line at distance x sunward of Earth
float halfWidth(float x, float pad){ float r0 = shp.x + pad; if (x >= r0) return 0.0; float a = 0.0, b = 2.9;
  for (int i = 0; i < 14; i++){ float m = .5*(a+b); float r = rmp(cos(m)) * r0 / shp.x; if (r*cos(m) > x) a = m; else b = m; }
  float m = .5*(a+b); return rmp(cos(m)) * r0 / shp.x * sin(m); }
vec2 mpNormal(vec2 p){ float r = length(p), th = atan(abs(p.y), p.x); float s = sin(th), c = cos(th); float d = shp.y * s / max(1.0 + c, .02);
  vec2 er = vec2(c, s), et = vec2(-s, c); vec2 n = normalize(er - d * et); return vec2(n.x, p.y < 0. ? -n.y : n.y); }
vec3 dip(vec3 r, vec3 m){ float d = max(length(r), .6); vec3 e = r / d; return (3.0 * dot(m, e) * e - m) / (d*d*d); }
vec3 inner(vec2 p){ vec3 m = -31000.0 * vec3(sin(shp.z), 0., cos(shp.z));
  vec3 b = dip(vec3(p.x, 0., p.y), m) + dip(vec3(p.x - 2.0 * shp.x, 0., p.y), m);
  float tail = smoothstep(-5., -13., p.x); b.x += tail * 28.0 * clamp(p.y * .7, -1., 1.); b.z *= mix(1., .35, tail); return b; }
float sheetX(float x){ return x <= ${NEAR}.0 ? -x : -(${NEAR}.0 + (x - ${NEAR}.0)); }
`;

const FILING_VS = COMMON + `
in vec2 q; in vec4 s; uniform float shadow, kind, flow; out float vRed, vShade, vA; out vec2 vq;
void main(){
  float U = ext.x, W = ${NEAR}.0 + U + ext.y; vec3 pos; vec3 B; float tau = 0., len, red = 0., a = 1.;
  if (kind < .5) {                                    // solar wind, moving towards Earth
    float x = ${NEAR}.0 + U - mod(s.x * W + flow * (0.9 + .2 * s.z), W);     // sunward distance in sheet units
    float y0 = (s.y * 2. - 1.) * ext.z; float hw = halfWidth(x, .45);
    float y = sign(y0) * sqrt(y0*y0 + hw*hw*.94);
    tau = x > ${NEAR}.0 ? (x - ${NEAR}.0) / U * ${TAU}.0 : (x - ${NEAR}.0) * .5;
    vec4 w = windAt(tau); B = w.xyz; len = mix(.46, 1.3, clamp(length(B) / 32., 0., 1.));
    vec2 p = vec2(x, y); float r = length(p), th = atan(abs(y), x), gap = r - rmp(cos(th));
    if (x < shp.x + 4.) { vec2 n = mpNormal(p); float k = exp(-max(gap, 0.) / 2.) * (1. - .75 * smoothstep(0., 8., -B.z)); vec2 b = B.xz; b -= n * dot(b, n) * k; B.xz = b; }
    red = smoothstep(.5, 9., -w.z); a = (w.w < .5 || gap < .25) ? 0. : 1.;
    a *= smoothstep(0., 1.2, ${NEAR}.0 + U - x) * smoothstep(0., 1.2, x + ext.y) * step(abs(y), ext.z - .35); pos = vec3(-x, y, .04 + .1 * s.w);
  } else {                            // Earth's field on the same sheet
    vec2 p = vec2(mix(-ext.y, 16., s.x), (s.y * 2. - 1.) * ext.z); float r = length(p); float gap = rmp(p.x / r) - r;
    B = inner(p); vec2 n = mpNormal(p); float k = exp(-max(gap, 0.) / 1.3); B.xz -= n * dot(B.xz, n) * k;
    len = mix(.42, .95, clamp((log(length(B)) - 2.5) / 4.5, 0., 1.)); a = (gap < .12 || r < 1.12) ? 0. : 1.;
    a *= smoothstep(0., 1.2, p.x + ext.y) * step(abs(p.y), ext.z - .35); pos = vec3(-p.x, p.y, .04 + .1 * s.w);
  }
  vec3 dir = normalize(vec3(-B.x, B.z, B.y) + 1e-5); float jit = (s.z - .5) * .32; float ca = cos(jit), sa = sin(jit); dir.xy = mat2(ca, sa, -sa, ca) * dir.xy;
  len *= .72 + .56 * s.w; float flat_ = length(dir.xy);
  vec2 side = flat_ > 1e-3 ? vec2(-dir.y, dir.x) / flat_ : vec2(1., 0.);
  vec3 P3 = pos + dir * q.x * len * .5 + vec3(side * q.y * (.045 + .03 * s.z), 0.);
  if (shadow > .5) P3 = vec3(P3.xy + vec2(.10, -.12) * (1. + max(pos.z, 0.) * .5), .01);
  gl_Position = a > 0. ? VP * vec4(P3, 1.) : vec4(2., 2., 2., 1.);
  vRed = red; vA = a; vShade = .5 + .5 * sin(atan(dir.y, dir.x) * 2. + 1.) ; vq = q;
}`;
const FILING_FS = `#version 300 es
precision highp float; in float vRed, vShade, vA; in vec2 vq; uniform float shadow; out vec4 o;
void main(){ float e = 1. - abs(vq.x); if (abs(vq.y) > mix(.35, 1., min(e * 5., 1.))) discard;
  if (shadow > .5) { o = vec4(.1, .125, .135, .13 * vA); return; }
  vec3 ink = mix(vec3(.085, .105, .115), vec3(.36, .40, .41), vShade * (.35 + .45 * step(0., vq.y))); vec3 red = mix(vec3(.70, .07, .03), vec3(.93, .24, .15), vShade * step(0., vq.y));
  o = vec4(mix(ink, red, vRed), vA); }`;

const FLAT_VS = COMMON + `in vec3 p; in vec4 c; out vec4 vc; void main(){ vc = c; gl_Position = VP * vec4(p, 1.); }`;
const FLAT_FS = `#version 300 es
precision highp float; in vec4 vc; out vec4 o; void main(){ o = vc; }`;

const EARTH_VS = COMMON + `in vec3 p; out vec3 vn; void main(){ vn = p; gl_Position = VP * vec4(p, 1.); }`;
const EARTH_FS = COMMON + `in vec3 vn; out vec4 o; uniform sampler2D land; uniform vec4 axis, maxis; uniform vec3 eye; uniform float oval, rot;
void main(){ vec3 n = normalize(vn); vec3 ax = axis.xyz; vec3 ref = normalize(cross(vec3(0., 0., 1.), ax)); vec3 up2 = cross(ax, ref);
  float lat = asin(clamp(dot(n, ax), -1., 1.)), lon = atan(dot(n, up2), dot(n, ref)) + rot;
  float L = texture(land, vec2(fract(lon / (2. * PI) + .5), .5 - lat / PI)).r;
  float day = smoothstep(-.12, .12, -n.x); vec3 c = mix(vec3(.80, .825, .82), vec3(.42, .46, .465), L); c *= mix(.42, 1.0, day);
  float ml = asin(clamp(dot(n, maxis.xyz), -1., 1.)) * 180. / PI; float w = smoothstep(oval - 1.5, oval, abs(ml)) * smoothstep(oval + 9., oval + 5., abs(ml));
  c = mix(c, vec3(.86, .13, .07), w * .9); float rim = pow(1. - max(dot(n, normalize(eye - n)), 0.), 3.); c = mix(c, vec3(.1,.125,.135), rim * .75); o = vec4(c, 1.); }`;

const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function look(eye, at, up) { const f = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), s = norm(cross(up, f)), u = cross(f, s);
  return new Float32Array([s[0], u[0], f[0], 0, s[1], u[1], f[1], 0, s[2], u[2], f[2], 0, -dot(s, eye), -dot(u, eye), -dot(f, eye), 1]); }
function persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); }

/** Sun direction and Earth's magnetic axis in the view frame (GSM), from the date. Low-precision solar position. */
export function geometry(unix) {
  const d = unix / 86400 - 10957.5, r = Math.PI / 180, L = (280.46 + 0.9856474 * d) * r, g = (357.528 + 0.9856003 * d) * r;
  const lam = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, eps = 23.439 * r;
  const sun = [Math.cos(lam), Math.cos(eps) * Math.sin(lam), Math.sin(eps) * Math.sin(lam)];
  const gst = (280.46062 + 360.98564737 * d) * r, plat = 80.8 * r, plon = -72.7 * r;                 // geomagnetic pole, IGRF 2025
  const mag = [Math.cos(plat) * Math.cos(gst + plon), Math.cos(plat) * Math.sin(gst + plon), Math.sin(plat)];
  const X = sun, Y = norm(cross(mag, X)), Z = cross(X, Y), toView = (v) => [-dot(v, X), dot(v, Z), dot(v, Y)];   // view: x right = tail, y = north, z = dusk
  return { tilt: Math.asin(dot(mag, X)), axis: toView([0, 0, 1]), mag: toView(mag), gst, sun, toView };
}

/** Lowest geomagnetic latitude of the auroral oval by Kp (SWPC, "Tips on viewing the aurora", which gives whole degrees). */
export const ovalLat = (k) => { const T = [66.5, 64.5, 62.4, 60.4, 58.3, 56.3, 54.2, 52.2, 50.1, 48.1], q = Math.min(Math.max(k, 0), 9), i = Math.min(Math.floor(q), 8); return T[i] + (T[i + 1] - T[i]) * (q - i); };

export function createScene(canvas, overlay, opts = {}) {
  const gl = opts.no3d ? null : canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' });
  const st = { r0: 10, alpha: 0.6, tilt: 0, wind: new Float32Array(SLOTS * 4), unix: Date.now() / 1000, kp: 2, yaw: -0.13, pitch: 0.3, flow: 0, U: 34, tail: TAIL, want: null, busy: false };
  const o2 = overlay.getContext('2d'); let W = 0, H = 0, D = 1, VP = null, eye = [0, 0, 1], dirty = true;
  const ext = () => [st.U, st.tail, HALF];

  function resize() { const r = canvas.getBoundingClientRect(); D = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; for (const c of [canvas, overlay]) { c.width = Math.max(1, Math.round(W * D)); c.height = Math.max(1, Math.round(H * D)); }
    const narrow = W < 700; st.U = narrow ? 11 : 34; st.tail = narrow ? 9 : TAIL; dirty = true; }
  function camera() { const w = NEAR + st.U + st.tail, cx = (st.tail - NEAR - st.U) / 2, asp = W / H, fov = 0.42; const fit = Math.max((w * 1.1) / 2 / (Math.tan(fov / 2) * asp), (HALF * 2 * 1.17) / 2 / Math.tan(fov / 2)) + 3;
    const cp = Math.cos(st.pitch); eye = [cx + fit * Math.sin(st.yaw) * cp, fit * Math.sin(st.pitch) * 0.9, fit * Math.cos(st.yaw) * cp]; VP = mul(persp(fov, asp, 1, fit * 3), look(eye, [cx, -0.35, 0], [0, 1, 0])); }
  const project = (x, y, z = 0) => { const v = [0, 1, 3].map((r) => VP[r] * x + VP[4 + r] * y + VP[8 + r] * z + VP[12 + r]); return [(v[0] / v[2] * 0.5 + 0.5) * W, (0.5 - v[1] / v[2] * 0.5) * H]; };
  const sx = (tau) => -(NEAR + (tau / TAU) * st.U);

  // ---------------------------------------------------------------- labels drawn on the sheet
  function labels() {
    o2.setTransform(D, 0, 0, D, 0, 0); o2.clearRect(0, 0, W, H); o2.fillStyle = '#4d565a'; o2.strokeStyle = '#4d565a'; o2.lineWidth = 1; const small = W < 700;
    o2.font = `500 ${small ? 11 : 13}px "Instrument Sans", sans-serif`; o2.textBaseline = 'middle'; o2.textAlign = 'center';
    const yb = -HALF + 0.0; for (const m of small ? [0, 30, 60] : [0, 10, 20, 30, 40, 50, 60]) { const a = project(sx(m), yb), b = project(sx(m), yb - 0.45); o2.beginPath(); o2.moveTo(...a); o2.lineTo(...b); o2.stroke(); const t = project(sx(m), yb - 1.25); o2.fillText(m ? `${m} min` : 'now', ...t); }
    let far = -1; for (let i = 0; i < SLOTS; i++) if (st.wind[i * 4 + 3] > 0.5) far = (i / (SLOTS - 1)) * 75 - 15;
    if (far < 48) { const c = project(sx((Math.max(far, 0) + 60) / 2), 0); const room = Math.abs(project(sx(60), 0)[0] - project(sx(Math.max(far, 0)), 0)[0]) - 8; for (const [q, dy] of room > 110 ? [['not measured yet', 0]] : room > 56 ? [['not', -13], ['measured', 0], ['yet', 13]] : []) o2.fillText(q, c[0], c[1] + dy); }
    const t = shp(); const nose = project(-t.r0, 0), tip = project(-t.r0, HALF - (small ? 2.4 : 1.6)); o2.setLineDash([2, 3]); o2.beginPath(); o2.moveTo(...nose); o2.lineTo(...tip); o2.stroke(); o2.setLineDash([]);
    const txt = `edge ${(t.r0 * 6.371).toFixed(0)},000 km from Earth`, tw = o2.measureText(txt).width + 14, bx = Math.min(tip[0] + 6, W - tw - 4); o2.fillStyle = '#f6f7f4'; o2.fillRect(bx, tip[1] - 11, tw, 22); o2.fillStyle = '#1a2022'; o2.textAlign = 'left'; o2.fillText(txt, bx + 7, tip[1] + 0.5);
  }
  const shp = () => ({ r0: st.r0, alpha: st.alpha });

  let api;
  if (!gl) api = flat(); else api = webgl();
  function webgl() {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    const prog = (v, f, at) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); at.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; };
    const buf = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return b; };
    const FP = prog(FILING_VS, FILING_FS, ['q', 's']), LP = prog(FLAT_VS, FLAT_FS, ['p', 'c']), EP = prog(EARTH_VS, EARTH_FS, ['p']);
    const quad = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    // low-discrepancy seeds spread the filings evenly without a visible grid
    const COUNT = [8600, 5600], total = Math.max(...COUNT), seeds = new Float32Array(total * 4); let rs = 7; const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < total; i++) seeds.set([(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.569840291) % 1, rnd(), rnd()], i * 4);
    const sb = buf(seeds), fv = gl.createVertexArray(); gl.bindVertexArray(fv); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    const sp = [], N = 48; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const P = (a, b) => { const t = (a / N) * Math.PI, f = (b / N) * 2 * Math.PI; return [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)]; }; sp.push(...P(i, j), ...P(i, j + 1), ...P(i + 1, j), ...P(i + 1, j), ...P(i, j + 1), ...P(i + 1, j + 1)); }
    const ev = gl.createVertexArray(); gl.bindVertexArray(ev); buf(new Float32Array(sp)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const lv = gl.createVertexArray(), lb = gl.createBuffer(); gl.bindVertexArray(lv); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    const wt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, wt); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const lt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, lt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    const im = new Image(); im.onload = () => { gl.bindTexture(gl.TEXTURE_2D, lt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); dirty = true; }; im.src = 'data/land.png';
    const use = (P) => { gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.VP, false, VP); if (P.u.shp) gl.uniform4f(P.u.shp, st.r0, st.alpha, st.tilt, 0); if (P.u.ext) gl.uniform3f(P.u.ext, ...ext()); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, wt); if (P.u.wind) gl.uniform1i(P.u.wind, 0); };
    function lines() {                                   // sheet, then geostationary ring
      const v = [], L = -(NEAR + st.U), R = st.tail, q = (x, y, c, z = 0) => v.push(x, y, z, ...c), P = [0.958, 0.964, 0.953, 1], Q = [0.93, 0.938, 0.926, 1], S = [0.1, 0.125, 0.135, 0.10];
      const rect = (x0, y0, x1, y1, a, b, z) => { q(x0, y0, a, z); q(x1, y0, b, z); q(x0, y1, a, z); q(x0, y1, a, z); q(x1, y0, b, z); q(x1, y1, b, z); };
      rect(L + 0.35, -HALF - 0.4, R + 0.35, HALF - 0.4, S, S, -0.3); rect(L, -HALF, R, HALF, P, Q, 0); const tri = v.length / 7;
      const geo = st.geo || [];
      for (const [a, c] of [...geo, ...(st.cap || [])]) q(a[0], a[1], c, a[2]);
      gl.bindVertexArray(lv); gl.bindBuffer(gl.ARRAY_BUFFER, lb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW); return { tri, geo: geo.length, cap: (st.cap || []).length };
    }
    return () => {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(...COL.paper, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, wt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SLOTS, 1, 0, gl.RGBA, gl.FLOAT, st.wind);
      gl.disable(gl.DEPTH_TEST); use(LP); const n = lines(); gl.drawArrays(gl.TRIANGLES, 0, n.tri);
      use(FP); gl.bindVertexArray(fv); gl.uniform1f(FP.u.flow, st.flow); const f = Math.min(1, Math.max(0.45, W / 1300));
      for (const s of [1, 0]) for (const k of [0, 1]) { gl.uniform1f(FP.u.shadow, s); gl.uniform1f(FP.u.kind, k); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(COUNT[k] * f)); }
      gl.enable(gl.DEPTH_TEST); use(EP); const g = st.geom; gl.uniform4f(EP.u.axis, ...g.axis, 0); gl.uniform4f(EP.u.maxis, ...g.mag, 0); gl.uniform3f(EP.u.eye, ...eye); gl.uniform1f(EP.u.oval, ovalLat(st.kp)); gl.uniform1f(EP.u.rot, st.rot); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lt); gl.uniform1i(EP.u.land, 1); gl.bindVertexArray(ev); gl.drawArrays(gl.TRIANGLES, 0, sp.length / 3);
      use(LP); gl.bindVertexArray(lv); gl.drawArrays(gl.TRIANGLES, n.tri, n.geo); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, n.tri + n.geo, n.cap); gl.depthMask(true);
      gl.bindVertexArray(null);
    };
  }

  // Flat drawing for browsers without WebGL 2: same data, same boundary, fewer filings.
  function flat() {
    const c = canvas.getContext('2d'); st.yaw = 0; st.pitch = 0;
    const at = (tau) => { const u = Math.round(Math.min(Math.max((tau + 15) / 75, 0), 1) * (SLOTS - 1)) * 4; return st.wind.subarray(u, u + 4); };
    return () => {
      c.setTransform(D, 0, 0, D, 0, 0); c.fillStyle = '#eceeeb'; c.fillRect(0, 0, W, H); const k = project(1, 0)[0] - project(0, 0)[0], R = (x, z) => { const r = Math.hypot(x, z); return st.r0 * (2 / Math.max(1 + x / r, 0.02)) ** st.alpha - r; };
      const n = Math.round(W * 2.2), w = NEAR + st.U + st.tail;
      for (let i = 0; i < n; i++) { const x = NEAR + st.U - ((0.5 + i * 0.7548776662) % 1) * w, z = (((0.5 + i * 0.569840291) % 1) * 2 - 1) * HALF, r = Math.hypot(x, z); if (r < 1.1) continue; let b, red = 0, L;
        if (R(x, z) > 0 && x < NEAR) { const s = Math.sin(st.tilt), co = Math.cos(st.tilt), d = (px) => { const q = Math.hypot(px, z), m = -(s * px + co * z) / q; return [(3 * m * px / q + s) / q ** 3, (3 * m * z / q + co) / q ** 3]; }, a = d(x), e = d(x - 2 * st.r0); b = [a[0] + e[0], a[1] + e[1]]; L = 0.6; } else { const q = at(x > NEAR ? ((x - NEAR) / st.U) * TAU : 0); if (q[3] < 0.5) continue; b = [q[0], q[2]]; red = -q[2]; L = 0.4 + Math.min(Math.hypot(q[0], q[1], q[2]) / 30, 1) * 0.8; }
        const m = Math.hypot(...b) || 1, p = project(-x, z), dx = (-b[0] / m) * L * k * 0.5, dy = (-b[1] / m) * L * k * 0.5; c.strokeStyle = red > 1 ? '#c81e14' : '#1a2022'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(p[0] - dx, p[1] - dy); c.lineTo(p[0] + dx, p[1] + dy); c.stroke(); }
      const e = project(0, 0); c.fillStyle = '#7d8789'; c.beginPath(); c.arc(e[0], e[1], k, 0, 7); c.fill();
      c.strokeStyle = '#1a2022'; c.lineWidth = 1.5; c.beginPath(); for (let a = -2.4; a <= 2.4; a += 0.05) { const r = st.r0 * (2 / (1 + Math.cos(a))) ** st.alpha, p = project(-r * Math.cos(a), r * Math.sin(a)); a === -2.4 ? c.moveTo(...p) : c.lineTo(...p); } c.stroke();
    };
  }

  /** Data for one moment: wind by minutes to arrival (-15..60), boundary inputs, time and activity. */
  function set({ wind, bz, p, unix, kp }) {
    st.wind.set(wind); const s = shue(Math.max(Math.min(bz, 20), -40), Math.max(p, 0.1)); st.want = s; st.kp = kp; st.unix = unix; st.geom = geometry(unix); st.tilt = st.geom.tilt;
    const g = st.geom, ref = norm(cross([0, 0, 1], g.axis)), up2 = cross(g.axis, ref), gm = g.toView([Math.cos(g.gst), Math.sin(g.gst), 0]); st.rot = -Math.atan2(dot(gm, up2), dot(gm, ref)); if (!st.ready) { st.r0 = s.r0; st.alpha = s.alpha; st.ready = true; }
    dirty = true;
  }
  function ring() { const out = []; for (let i = 0; i < 120; i++) { const P = (a) => [-6.61 * Math.cos(a), 0, 6.61 * Math.sin(a)], a = (i / 120) * 2 * Math.PI, m = Math.cos(a), outside = 6.61 > st.r0 * (2 / (1 + m + 1e-6)) ** st.alpha; out.push([P(a), P(a + 0.0524), outside ? [0.8, 0.1, 0.05, 1] : [0.1, 0.125, 0.135, 1]]); } // the sunward cap of the boundary, standing out of the sheet: darker where it turns away from the viewer
    const cap = [], P = (th, ph) => { const r = st.r0 * (2 / (1 + Math.cos(th))) ** st.alpha; return [-r * Math.cos(th), r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph)]; };
    let top = 0; while (top < 2 && P(top, 0)[1] < HALF - 1.4) top += 0.02; const N = 14, M = 28, V = [];
    for (let i = 0; i <= N; i++) for (let k = 0; k <= M; k++) { const th = Math.max((i / N) * top, 1e-3), ph = (k / M) * Math.PI, a = P(th, ph), b = P(th + 0.01, ph), c = P(th, ph + 0.01); const n = norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])), v = norm([eye[0] - a[0], eye[1] - a[1], eye[2] - a[2]]); V.push([a, [0.1, 0.125, 0.135, 0.05 + 0.6 * (1 - Math.abs(dot(n, v))) ** 2.4]]); }
    for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) { const q = i * (M + 1) + k; cap.push(V[q], V[q + 1], V[q + M + 1], V[q + M + 1], V[q + 1], V[q + M + 2]); }
    const rim = P.bind(null, top); for (let i = 0; i < 60; i++) out.push([rim((i / 60) * Math.PI), rim(((i + 1) / 60) * Math.PI), [0.1, 0.125, 0.135, 0.55], 0.99]);
    st.cap = cap; st.geo = out.flatMap(([a, b, c, w = 0.955]) => { const A = a.map((x) => x * w), B = b.map((x) => x * w); return [[a, c], [b, c], [A, c], [A, c], [b, c], [B, c]]; }); }
  let prev = 0, running = true; const still = matchMedia('(prefers-reduced-motion: reduce)');
  function frame(now) {
    requestAnimationFrame(frame); if (!running || !st.ready || !W) return; const dt = Math.min((now - prev) / 1000, 0.05); prev = now;
    if (st.want) { const k = still.matches ? 1 : 1 - Math.exp(-dt * 6); const a = st.want.r0 - st.r0, b = st.want.alpha - st.alpha; if (Math.abs(a) + Math.abs(b) > 1e-3) { st.r0 += a * k; st.alpha += b * k; dirty = true; } }
    if (gl && !still.matches) { st.flow += dt * (st.speed || 1.1); dirty = true; }
    if (!dirty) return; dirty = false; camera(); ring(); api(); labels();
  }
  new ResizeObserver(resize).observe(canvas); resize();
  new IntersectionObserver((e) => { running = e[0].isIntersecting; dirty = true; }).observe(canvas); document.addEventListener('visibilitychange', () => { running = !document.hidden; });
  if (gl) { let drag = null; overlay.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') return; drag = [e.clientX, e.clientY, st.yaw, st.pitch]; overlay.setPointerCapture(e.pointerId); }); overlay.addEventListener('pointermove', (e) => { if (!drag) return; st.yaw = Math.min(0.75, Math.max(-0.75, drag[2] - (e.clientX - drag[0]) * 0.004)); st.pitch = Math.min(0.7, Math.max(-0.2, drag[3] + (e.clientY - drag[1]) * 0.004)); dirty = true; }); overlay.addEventListener('pointerup', () => { drag = null; }); }
  requestAnimationFrame(frame);
  return { set, state: st, webgl: !!gl, turn(dy, dp) { st.yaw = Math.min(0.75, Math.max(-0.75, st.yaw + dy)); st.pitch = Math.min(0.7, Math.max(-0.2, st.pitch + dp)); dirty = true; }, redraw() { dirty = true; } };
}
export const WIND_SLOTS = SLOTS;
