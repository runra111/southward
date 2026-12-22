// Boosted trees exported by ml/export.py, evaluated directly. No server and no ML library.
const G = ['G1', 'G2', 'G3', 'G4'];
export const LEVELS = G, HORIZONS = [1, 3, 6];

export async function loadModel(base = 'data/') {
  const [meta, buf] = await Promise.all([fetch(base + 'model.json').then((r) => { if (!r.ok) throw Error('model.json ' + r.status); return r.json(); }), fetch(base + 'model.bin').then((r) => { if (!r.ok) throw Error('model.bin ' + r.status); return r.arrayBuffer(); })]);
  return parse(meta, buf);
}

export function parse(meta, buf) {
  const n = meta.nodes; let o = 0;
  const take = (C, k) => { const a = new C(buf, o, k); o += a.byteLength; return a; };
  const value = take(Float32Array, n), right = take(Uint16Array, n), feat = take(Uint8Array, n), miss = take(Uint8Array, n);
  return { meta, value, right, feat, miss };
}

/** Predicted peak index per horizon. Leaves have feat 255; the left child is always the next node. */
export function scores(m, f) {
  const x = m.meta.features.map((k) => { const v = f[k]; return Number.isFinite(v) ? Math.fround(v) : NaN; });
  return m.meta.horizons.map((h) => {
    let s = h.base;
    for (const start of h.trees) {
      let i = start;
      while (m.feat[i] !== 255) { const v = x[m.feat[i]]; i = (Number.isNaN(v) ? m.miss[i] : v <= m.value[i]) ? i + 1 : start + m.right[i]; }
      s += m.value[i];
    }
    return s;
  });
}

/** Chance of reaching each level: [horizon][level]. Forced to fall with level and rise with horizon. */
export function chances(m, score) {
  const P = score.map((s, h) => { const q = Math.min(Math.max(s, 0), 12), z = [q, Math.max(q - 4, 0), Math.max(q - 6, 0)];
    return m.meta.horizons[h].links.map((l) => 1 / (1 + Math.exp(-(l[0] + l[1] * z[0] + l[2] * z[1] + l[3] * z[2])))); });
  for (const r of P) for (let g = 1; g < 4; g++) r[g] = Math.min(r[g], r[g - 1]);
  for (let h = 1; h < P.length; h++) for (let g = 0; g < 4; g++) P[h][g] = Math.max(P[h][g], P[h - 1][g]);
  return P;
}
