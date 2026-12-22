// Solar wind measurements -> the feature row used by the model. Mirrors ml/features.py and ml/data.py; tests compare both.
export const STEP = 300, LATENCY = 1, AHEAD = 14, DIST_KM = 1.41e6;
const N = NaN, ok = Number.isFinite;

/** Newell et al. (2007) coupling, v in km/s, by/bz in nT. */
export function coupling(v, by, bz) {
  const bt = Math.hypot(by, bz);
  if (!ok(v) || !ok(bt)) return N;
  const s2 = bt > 0 ? (1 - bz / Math.max(bt, 1e-9)) / 2 : 0;
  return v ** (4 / 3) * bt ** (2 / 3) * Math.min(Math.max(s2, 0), 1) ** (4 / 3);
}

/** Median of the finite values, or NaN. */
const median = (a) => { const b = a.filter(ok).sort((x, y) => x - y), n = b.length; return n ? (n & 1 ? b[n >> 1] : (b[n / 2 - 1] + b[n / 2]) / 2) : N; };

/**
 * Move 1-minute measurements at L1 to a 5-minute grid of arrival time at the bow shock.
 * m: {t0 (unix s of minute 0), v, n, bx, by, bz, bt} arrays; returns grid arrays from g0 (unix s, multiple of 300).
 * known[i] is the clock time, in grid steps, at which cell i had been measured and received.
 */
export function propagate(m, g0, cells) {
  const len = m.bz.length, v = m.v.map((x) => (x < 200 || x > 3000 ? N : x));
  const speed = new Float64Array(len); let last = N, age = 0;
  for (let i = 0; i < len; i++) {
    const med = median(v.slice(Math.max(0, i - 29), i + 1));
    if (ok(med)) { last = med; age = 0; } else age++;
    speed[i] = ok(last) && age <= 180 ? last : 400;
  }
  const cell = new Int32Array(len), newest = new Float64Array(cells).fill(-1);
  for (let i = 0; i < len; i++) {
    cell[i] = Math.floor(((i + DIST_KM / speed[i] / 60) * 60 + m.t0 - g0) / STEP);
    if (cell[i] >= 0 && cell[i] < cells) newest[cell[i]] = Math.max(newest[cell[i]], i);
  }
  const run = new Float64Array(cells); let mx = -1;
  for (let c = 0; c < cells; c++) { mx = Math.max(mx, newest[c]); run[c] = mx; }
  const out = { known: new Float64Array(cells) };
  for (const k of ['bx', 'by', 'bz', 'bt', 'v', 'n']) {
    const src = k === 'v' ? v : m[k]; if (!src) continue;
    const s = new Float64Array(cells), c = new Float64Array(cells);
    for (let i = 0; i < len; i++) { const q = cell[i]; if (q >= 0 && q < cells && i >= run[q] - 30 && ok(src[i])) { s[q] += src[i]; c[q]++; } }
    out[k] = Array.from(s, (x, i) => (c[i] ? x / c[i] : N));
  }
  for (let c = 0; c < cells; c++) out.known[c] = newest[c] >= 0 ? (newest[c] * 60 + 60 + m.t0 - g0) / STEP + LATENCY : c;
  return out;
}

const ffill = (x, limit) => { let last = N, age = 0; return x.map((q) => { if (ok(q)) { last = q; age = 0; return q; } age++; return age <= limit ? last : N; }); };

/** Series derived once per grid. */
export function derive(g) {
  const v = ffill(g.v, 36), n = ffill(g.n, 12);
  return { ...g, v, n, cpl: v.map((q, i) => coupling(q, g.by[i], g.bz[i])), p: v.map((q, i) => 1.6726e-6 * n[i] * q * q), vbs: v.map((q, i) => (q * Math.max(-g.bz[i], 0)) / 1000) };
}

const mean = (x, a, b, need = 1) => { let s = 0, c = 0; for (let i = Math.max(a, 0); i <= b; i++) if (ok(x[i])) { s += x[i]; c++; } return c >= need && c ? s / c : N; };
const ext = (x, a, b, f) => { let r = N; for (let i = Math.max(a, 0); i <= b; i++) if (ok(x[i])) r = ok(r) ? f(r, x[i]) : x[i]; return r; };
const back = (x, t, k) => mean(x, t - k + 1, t, k / 3);

/** kp: [{t (interval start, unix s), v}], dst likewise, sorted by time. Values count as published 30 minutes after their interval ends. */
export function indexFeatures(now, kp, dst) {
  const K = (s) => kp.get(s) ?? N, D = (s) => dst.get(s) ?? N;
  const i = (Math.floor((now - 1800) / 10800) - 1) * 10800, j = (Math.floor((now - 1800) / 3600) - 1) * 3600;
  const kk = Array.from({ length: 8 }, (_, m) => K(i - m * 10800)), dd = Array.from({ length: 24 }, (_, m) => D(j - m * 3600));
  return { kp_last: K(i), kp_prev: K(i - 10800), kp_max24h: ext(kk, 0, 7, Math.max), dst_last: D(j), dst_drop3h: D(j) - D(j - 10800), dst_min24h: ext(dd, 0, 23, Math.min) };
}

/** g: derived grid starting at g0; now: issue time in unix seconds (multiple of 300). */
export function row(g, g0, now, idx) {
  const T = Math.round((now - g0) / STEP), t = T - 1, f = {};
  for (const [name, k] of [['30m', 6], ['1h', 12], ['3h', 36], ['6h', 72], ['12h', 144], ['24h', 288]]) f['cpl_' + name] = back(g.cpl, t, k);
  f.bz_30m = back(g.bz, t, 6); f.bz_1h = back(g.bz, t, 12); f.bz_3h = back(g.bz, t, 36);
  f.bz_min1h = ext(g.bz, t - 11, t, Math.min); f.bz_min3h = ext(g.bz, t - 35, t, Math.min);
  f.vbs_1h = back(g.vbs, t, 12); f.vbs_3h = back(g.vbs, t, 36); f.vbs_6h = back(g.vbs, t, 72);
  f.v_1h = back(g.v, t, 12); f.v_rise3h = f.v_1h - back(g.v, t - 36, 12); f.v_max24h = ext(g.v, t - 287, t, Math.max);
  f.n_1h = back(g.n, t, 12); f.p_1h = back(g.p, t, 12); f.p_max3h = ext(g.p, t - 35, t, Math.max);
  f.bt_1h = back(g.bt, t, 12); f.bt_max3h = ext(g.bt, t - 35, t, Math.max); f.bt_max12h = ext(g.bt, t - 143, t, Math.max);
  f.by_abs1h = Math.abs(back(g.by, t, 12));
  const seen = (x) => Array.from({ length: AHEAD }, (_, k) => (g.known[t + 1 + k] <= T ? x[t + 1 + k] : N));
  const c = seen(g.cpl), bz = seen(g.bz), p = seen(g.p);
  f.t_cpl_a = mean(c, 0, 3); f.t_cpl_b = mean(c, 4, 7); f.t_cpl_c = mean(c, 8, 13); f.t_cpl = mean(c, 0, 13);
  f.t_bz = mean(bz, 0, 13); f.t_bzmin = ext(bz, 0, 13, Math.min); f.t_p = mean(p, 0, 13); f.t_pmax = ext(p, 0, 13, Math.max);
  f.t_v = mean(seen(g.v), 0, 13); f.t_bt = mean(seen(g.bt), 0, 13);
  let last = -1; bz.forEach((x, i) => { if (ok(x)) last = i; });
  f.t_bzlast = last >= 0 ? bz[last] : N; f.t_minutes = last >= 0 ? (last + 1) * 5 : 0;
  Object.assign(f, idx);
  const ut = ((now / 86400) % 1) * 2 * Math.PI, doy = ((((now - 946684800) / 86400) % 365.2425) / 365.2425) * 2 * Math.PI;
  f.ut_sin = Math.sin(ut); f.ut_cos = Math.cos(ut); f.doy_sin = Math.sin(doy); f.doy_cos = Math.cos(doy);
  return f;
}

/** Shue et al. (1998) magnetopause: r = r0 (2 / (1 + cos th))^alpha, in Earth radii. bz in nT, p in nPa. */
export function shue(bz, p) {
  const r0 = (10.22 + 1.29 * Math.tanh(0.184 * (bz + 8.14))) * p ** (-1 / 6.6);
  return { r0, alpha: (0.58 - 0.007 * bz) * (1 + 0.024 * Math.log(p)) };
}
