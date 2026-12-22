// The browser code must give the same features, scores and chances as the Python that trained the model.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { shue, coupling, indexFeatures } from '../site/js/features.js'; import { parse } from '../site/js/model.js'; import { parseWind } from '../site/js/feed.js'; import { geometry } from '../site/js/scene.js';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url)), J = (p) => JSON.parse(read(p));
const bin = read('site/data/model.bin'), model = parse(J('site/data/model.json'), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));
globalThis.location = { href: 'http://localhost/' }; globalThis.fetch = async (u) => ({ ok: true, json: async () => J('site/' + u) });
const { bundled, moment } = await import('../site/js/feed.js');

for (const c of J('tests/fixture.json')) test(`same forecast as Python: ${new Date(c.t * 1000).toISOString()}`, async () => {
  const s = await bundled(`storm-${c.storm}.json`, 'replay'), m = moment(s, model, c.t);
  for (const [k, v] of Object.entries(c.features)) { const x = m.f[k]; if (v === null) assert.ok(!Number.isFinite(x), `${k} should be missing, got ${x}`); else assert.ok(Math.abs(x - v) <= 1e-3 * Math.max(1, Math.abs(v)), `${k}: ${x} vs ${v}`); }
  m.score.forEach((x, h) => assert.ok(Math.abs(x - c.scores[h]) < 0.02, `score ${h}: ${x} vs ${c.scores[h]}`));
  m.P.flat().forEach((x, i) => assert.ok(Math.abs(x - c.P.flat()[i]) < 0.01));
});
test('nothing from after the moment changes the forecast', async () => {
  const f = J('site/data/storm-2024-05.json'), t = Date.UTC(2024, 4, 10, 18) / 1000, a = moment(await bundled('storm-2024-05.json', 'replay'), model, t);
  const cut = Math.floor((t - 300 - f.t0) / 60); for (const k of ['v', 'n', 'bx', 'by', 'bz', 'bt']) for (let i = cut + 1; i < f[k].length; i++) f[k][i] = 999; const wipe = (o, lag) => o.v.forEach((_, i) => { if (o.t0 + (i + 1) * o.dt + lag > t) o.v[i] = -999; }); wipe(f.kp, 1800); wipe(f.dst, 1800);
  const old = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, json: async () => f }); const b = moment(await bundled('x', 'replay'), model, t); globalThis.fetch = old; assert.deepEqual(b.P, a.P);
});
test('chances fall with level and rise with horizon', async () => { const s = await bundled('storm-2024-10.json', 'replay'); for (let t = Math.ceil(s.from / 1800) * 1800; t < s.to; t += 1800) { const { P } = moment(s, model, t); for (let h = 0; h < 3; h++) for (let g = 0; g < 4; g++) { assert.ok(P[h][g] >= 0 && P[h][g] <= 1); if (g) assert.ok(P[h][g] <= P[h][g - 1]); if (h) assert.ok(P[h][g] >= P[h - 1][g]); } } });
test('Shue 1998 boundary: published behaviour', () => { const q = shue(0, 2); assert.ok(Math.abs(q.r0 - 10.25) < 0.1, String(q.r0)); assert.ok(shue(-20, 20).r0 < 6.6); assert.ok(shue(5, 1).r0 > shue(-5, 1).r0); });
test('coupling is zero for northward field and largest for southward', () => { assert.ok(coupling(400, 0, 5) < 1e-6); assert.ok(coupling(400, 0, -5) > coupling(400, 5, 0)); assert.ok(Number.isNaN(coupling(NaN, 0, 5))); });
test('Kp and Dst count only after they are published', () => { const kp = new Map([[0, 1], [10800, 9]]), d = new Map([[18000, -10], [21600, -200]]); assert.equal(indexFeatures(21600 + 1799, kp, d).kp_last, 1); assert.equal(indexFeatures(21600 + 1800, kp, d).kp_last, 9); assert.equal(indexFeatures(25200, kp, d).dst_last, -10); });
test('NOAA table with holes and nulls', () => { const m = parseWind([['time_tag', 'speed', 'density', 'bx', 'by', 'bz', 'bt'], ['2026-01-01T00:00:00Z', 400, null, 1, 2, 3, 4], ['2026-01-01T00:03:00Z', 410, 5, 1, 2, -3, 4]]); assert.equal(m.bz.length, 4); assert.ok(Number.isNaN(m.n[0]) && Number.isNaN(m.bz[1])); assert.equal(m.bz[3], -3); assert.throws(() => parseWind([['time_tag']])); });
test('Sun and magnetic axis: tilt is large in June, small near March equinox midday', () => { const a = geometry(Date.UTC(2025, 5, 21, 17) / 1000).tilt * 57.3, b = geometry(Date.UTC(2025, 11, 21, 5) / 1000).tilt * 57.3; assert.ok(a > 28 && a < 34, String(a)); assert.ok(b < -28 && b > -34, String(b)); });
