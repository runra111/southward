// Where the numbers come from: NOAA live, a bundled dated sample, or a bundled past storm.
import { STEP, propagate, derive, indexFeatures, row } from './features.js';
import { scores, chances } from './model.js';

const SWPC = 'https://services.swpc.noaa.gov/products/';
const sec = (s) => Date.parse(s.endsWith('Z') ? s : s + 'Z') / 1000;
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

async function json(url, ms = 20000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw Error(`${r.status} from ${new URL(url, location.href).pathname}`); return await r.json(); } finally { clearTimeout(t); }
}

/** NOAA's table-of-rows JSON -> one-minute arrays without holes. */
export function parseWind(table) {
  const head = table[0], c = Object.fromEntries(head.map((h, i) => [h, i])), rows = table.slice(1); if (!rows.length) throw Error('NOAA sent an empty solar wind file');
  const t0 = sec(rows[0][c.time_tag]), len = Math.round((sec(rows.at(-1)[c.time_tag]) - t0) / 60) + 1, m = { t0 };
  for (const [k, q] of [['v', 'speed'], ['n', 'density'], ['bx', 'bx'], ['by', 'by'], ['bz', 'bz'], ['bt', 'bt']]) { m[k] = new Array(len).fill(NaN); for (const r of rows) { const i = Math.round((sec(r[c.time_tag]) - t0) / 60), x = num(r[c[q]]); if (i >= 0 && i < len && x > -9000) m[k][i] = x; } }
  return m;
}
export const parseIndex = (rows, key) => new Map(rows.map((r) => [sec(r.time_tag), num(r[key] ?? r[key.toLowerCase()])]).filter((r) => Number.isFinite(r[1])));

export async function live() {
  const [wind, kp, dst, fc] = await Promise.all([json(SWPC + 'geospace/propagated-solar-wind.json', 40000), json(SWPC + 'noaa-planetary-k-index.json').catch(() => []), json(SWPC + 'kyoto-dst.json').catch(() => []), json(SWPC + 'noaa-planetary-k-index-forecast.json').catch(() => [])]);
  const m = parseWind(wind); return session({ mode: 'live', m, kp: parseIndex(kp, 'Kp'), dst: parseIndex(dst, 'dst'), official: fc.filter((r) => r.observed !== 'observed').map((r) => ({ t: sec(r.time_tag), kp: num(r.kp) })), now: Date.now() / 1000 });
}

/** Bundled files: compact integers, see ml/bundle.py. */
export async function bundled(file, mode) {
  const d = await json('data/' + file), un = (a, s) => a.map((x) => (x === null ? NaN : x / s)), m = { t0: d.t0, v: un(d.v, 10), n: un(d.n, 10), bx: un(d.bx, 10), by: un(d.by, 10), bz: un(d.bz, 10), bt: un(d.bt, 10) };
  const map = (o) => new Map(o.v.map((x, i) => [o.t0 + i * o.dt, x]).filter((r) => r[1] !== null));
  return session({ mode, m, kp: map(d.kp), dst: map(d.dst), hp: d.hp ? map(d.hp) : null, now: d.now, from: d.from, to: d.to, title: d.title });
}

function session({ mode, m, kp, dst, hp = null, official = [], now, from, to, title }) {
  const end = m.t0 + m.bz.length * 60, g0 = Math.floor(m.t0 / STEP) * STEP, cells = Math.ceil((end - g0) / STEP) + 30, g = derive(propagate(m, g0, cells));
  const last = Math.floor(Math.min(now ?? end, end + 1800) / STEP) * STEP;
  return { mode, title, g, g0, kp, dst, hp, official, from: from ?? Math.max(last - 36 * 3600, g0 + 6 * 3600), to: to ?? last, measuredTo: end };
}

const at = (s, x, t) => x[Math.round((t - s.g0) / STEP)] ?? NaN;

/** Everything known at time t. */
export function moment(s, model, t) {
  const f = row(s.g, s.g0, t, indexFeatures(t, s.kp, s.dst)), sc = scores(model, f), wind = new Float32Array(80 * 4), T = Math.round((t - s.g0) / STEP);
  for (let i = 0; i < 80; i++) { const q = T + Math.floor(((i / 79) * 75 - 15) / 5), seen = q >= 0 && q < s.g.bz.length && s.g.known[q] <= T + 0.01, ok = seen && Number.isFinite(s.g.bz[q]); wind.set([ok ? (Number.isFinite(s.g.bx?.[q]) ? s.g.bx[q] : 0) : 0, ok ? s.g.by[q] : 0, ok ? s.g.bz[q] : 0, ok ? 1 : 0], i * 4); }
  const mean = (x, n) => { let a = 0, c = 0; for (let i = T - n; i < T; i++) if (Number.isFinite(x[i])) { a += x[i]; c++; } return c ? a / c : NaN; };
  return { t, f, score: sc, P: chances(model, sc), wind, bz: mean(s.g.bz, 2), by: mean(s.g.by, 2), v: mean(s.g.v, 2), n: mean(s.g.n, 2), p: mean(s.g.p, 2), stale: !Number.isFinite(f.bz_1h) && !Number.isFinite(f.t_bz), noPlasma: !Number.isFinite(f.v_1h) };
}
export const bzAt = (s, t) => at(s, s.g.bz, t);
