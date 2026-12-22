// The timeline under the sheet: odds as issued, the measured north-south field, and what the index then did.
const INK = '#1a2022', MID = '#4d565a', RULE = '#bcc3c1', RED = '#c81e14';
export const LEVEL = [4.667, 5.667, 6.667, 7.667];
const hhmm = (t) => new Date(t * 1000).toISOString().slice(11, 16), day = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** o: {s, from, to, t, probs:[{t,p}], act, level, hz, bz(t), bars:[{t,dt,v}], barName, hidden} */
export function drawTimeline(cv, o) {
  const D = Math.min(devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight, c = cv.getContext('2d'); cv.width = W * D; cv.height = H * D; c.setTransform(D, 0, 0, D, 0, 0); c.clearRect(0, 0, W, H);
  const small = W < 700, L = small ? 0 : 172, R = W, X = (t) => L + ((t - o.from) / (o.end - o.from)) * (R - L); c.font = `400 ${small ? 13 : 15}px "Instrument Sans",sans-serif`; c.textBaseline = 'alphabetic';
  const lane = small ? [[18, 66], [90, 142], [168, 196]] : [[4, 68], [84, 144], [158, 192]];
  const label = (i, a, b) => { c.textAlign = 'left'; c.fillStyle = INK; if (small) { c.fillText(a, 0, lane[i][0] - 5); return; } c.fillText(a, 0, lane[i][0] + 14); c.fillStyle = MID; c.fillText(b, 0, lane[i][0] + 33); };
  // hours and days
  c.strokeStyle = RULE; c.lineWidth = 1; const span = o.end - o.from, st = [3600, 7200, 10800, 21600, 43200, 86400].find((s) => ((R - L) * s) / span > (small ? 62 : 84)) || 86400;
  for (let t = Math.ceil(o.from / st) * st; t <= o.end; t += st) { const x = Math.round(X(t)) + 0.5, mid = t % 86400 === 0; c.globalAlpha = mid ? 1 : 0.5; c.beginPath(); c.moveTo(x, lane[0][0]); c.lineTo(x, lane[2][1]); c.stroke(); c.globalAlpha = 1; c.fillStyle = mid ? INK : MID; c.textAlign = 'center'; if (x > L + 24 && x < R - 24) c.fillText(mid ? day(t) : hhmm(t), x, H - 6); }
  // odds
  const [a0, a1] = lane[0], Y = (p) => a1 - p * (a1 - a0); const known = o.probs.filter((q) => q.t <= o.t), later = o.hidden ? [] : o.probs.filter((q) => q.t >= o.t);
  const area = (q, fill) => { if (q.length < 2) return; c.beginPath(); c.moveTo(X(q[0].t), a1); for (const r of q) c.lineTo(X(r.t), Y(r.p)); c.lineTo(X(q.at(-1).t), a1); c.closePath(); c.fillStyle = fill; c.fill(); };
  const line = (q, col) => { c.beginPath(); q.forEach((r, i) => (i ? c.lineTo(X(r.t), Y(r.p)) : c.moveTo(X(r.t), Y(r.p)))); c.strokeStyle = col; c.lineWidth = 1.6; c.stroke(); };
  area(known, 'rgba(26,32,34,.16)'); line(known, INK); c.globalAlpha = 0.3; line(later, INK); c.globalAlpha = 1;
  c.setLineDash([5, 4]); c.strokeStyle = RED; c.lineWidth = 1.2; c.beginPath(); c.moveTo(L, Y(o.act)); c.lineTo(R, Y(o.act)); c.stroke(); c.setLineDash([]);
  c.fillStyle = RED; c.textAlign = 'right'; c.fillText(`act at ${Math.round(o.act * 100)}%`, R - 2, Y(o.act) - 5); label(0, `Chance of ${o.level}+`, `within ${o.hz} hours`);
  // field
  const [b0, b1] = lane[1], mB = Math.max(10, ...o.field.map((q) => Math.abs(q.b)).filter(Number.isFinite)), zB = (b0 + b1) / 2, YB = (b) => zB - (b / mB) * ((b1 - b0) / 2), w = Math.max(1, ((R - L) * 300) / span + 0.4);
  for (const q of o.field) { if (!Number.isFinite(q.b)) continue; const seen = q.t <= o.seenTo; if (!seen && o.hidden) continue; c.globalAlpha = seen ? 1 : 0.22; c.fillStyle = q.b < 0 ? RED : INK; const y = YB(q.b); c.fillRect(X(q.t), Math.min(y, zB), w, Math.max(Math.abs(y - zB), 0.6)); }
  c.globalAlpha = 1; label(1, 'Field at Earth', small ? '' : `up to ${Math.round(mB)} nT, red is south`); if (small) { c.fillStyle = RED; c.textAlign = 'right'; c.fillText('red is southward', R, b0 - 5); }
  // index
  const [d0, d1] = lane[2], YK = (k) => d1 - (Math.min(k, 11) / 11) * (d1 - d0);
  for (const q of o.bars) { const done = q.t + q.dt <= o.t; if (!done && o.hidden) continue; c.globalAlpha = done ? 1 : 0.25; c.fillStyle = q.v >= LEVEL[o.li] ? RED : INK; c.fillRect(X(q.t) + 0.5, YK(q.v), Math.max(((R - L) * q.dt) / span - 1, 1), d1 - YK(q.v)); }
  c.globalAlpha = 1; label(2, o.barName, small ? '' : 'red reached ' + o.level);
  // cursor
  const x = X(o.t), xe = X(Math.min(o.seenTo, o.end)); c.fillStyle = 'rgba(200,30,20,.09)'; c.fillRect(x, b0 - 4, xe - x, b1 - b0 + 8); c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(x, a0 - 3); c.lineTo(x, lane[2][1] + 2); c.stroke(); c.fillStyle = INK; c.beginPath(); c.moveTo(x - 7, a0 - 4); c.lineTo(x + 7, a0 - 4); c.lineTo(x, a0 + 6); c.fill();
}

const el = (n, a = {}, t) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in a) e.setAttribute(k, a[k]); if (t !== undefined) e.textContent = t; return e; };

/** Skill bars: rows of competitors per level. */
export function drawSkill(host, ev, h = 1) {
  const S = ev.skill.ace, rows = [['model', 'Southward'], ['noindex', 'Southward, wind only'], ['newell', 'Published wind formula'], ['persistence', 'Current activity continues']], small = host.clientWidth < 560, W = small ? 400 : 760, gh = small ? 134 : 104, H = gh * 4 + 26, L = small ? 0 : 190, dy = small ? 28 : 0, svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Brier skill by storm level and method' });
  const X = (v) => L + Math.max(v, 0) * ((W - L - (small ? 40 : 60)) / (small ? 0.66 : 0.7));
  for (const v of [0, 0.2, 0.4, 0.6]) { svg.append(el('line', { x1: X(v), x2: X(v), y1: 0, y2: gh * 4, stroke: RULE })); svg.append(el('text', { x: X(v), y: H - 4, 'text-anchor': 'middle' }, v.toFixed(1))); }
  for (let g = 0; g < 4; g++) { const y = g * gh; svg.append(el('text', { x: 0, y: y + 16, class: 'k', style: 'font-weight:600' }, `G${g + 1} or more`)); svg.append(el('text', small ? { x: W, y: y + 16, 'text-anchor': 'end' } : { x: 0, y: y + 36 }, `${S.model[h * 4 + g].n} half hours`));
    rows.forEach(([k, name], i) => { const r = S[k][h * 4 + g], yy = y + 4 + dy + i * 21; svg.append(el('rect', { x: X(0), y: yy, width: Math.max(X(r.bss) - X(0), 1), height: 14, fill: i === 0 ? RED : i === 1 ? '#8d2a22' : i === 2 ? '#7c878a' : '#a9b2b2' }));
      if (r.ci && i === 0) svg.append(el('path', { d: `M${X(r.ci[0])} ${yy + 7}H${X(r.ci[1])}M${X(r.ci[0])} ${yy + 3}v8M${X(r.ci[1])} ${yy + 3}v8`, stroke: INK, 'stroke-width': 1.3, fill: 'none' }));
      const xx = Math.max(X(r.bss), r.ci && i === 0 ? X(r.ci[1]) : 0) + 7; svg.append(el('text', { x: xx, y: yy + 12, class: small && g === 0 ? '' : i ? '' : 'k', style: 'font-size:14px' }, `${r.bss.toFixed(2)}${g === 0 && !small ? '  ' + name : ''}`)); }); }
  host.replaceChildren(svg); if (small) { const k = document.createElement('p'); k.className = 'key'; k.innerHTML = rows.map(([, n], i) => `<span><i style="background:${[RED, '#8d2a22', '#7c878a', '#a9b2b2'][i]}"></i>${n}</span>`).join(''); host.prepend(k); }
}

export function drawReliability(host, ev, h = 1) {
  const W = 380, S = 330, L = 44, svg = el('svg', { viewBox: `0 0 ${W} ${S + 44}`, role: 'img', 'aria-label': 'Reliability of the stated chances' }), X = (p) => L + p * (W - L - 10), Y = (p) => S - p * (S - 10);
  for (const p of [0, 0.25, 0.5, 0.75, 1]) { svg.append(el('line', { x1: X(0), x2: X(1), y1: Y(p), y2: Y(p), stroke: RULE })); svg.append(el('text', { x: L - 8, y: Y(p) + 5, 'text-anchor': 'end' }, `${p * 100}%`)); svg.append(el('text', { x: X(p), y: S + 20, 'text-anchor': 'middle' }, `${p * 100}%`)); }
  svg.append(el('text', { x: X(1), y: S + 40, 'text-anchor': 'end' }, 'chance given')); svg.append(el('line', { x1: X(0), y1: Y(0), x2: X(1), y2: Y(1), stroke: MID, 'stroke-dasharray': '4 4' }));
  [[0, INK, 'G1 or more'], [2, RED, 'G3 or more']].forEach(([g, col, name], i) => { const q = ev.reliability[`${h}${g}`]; svg.append(el('path', { d: q.map((r, j) => `${j ? 'L' : 'M'}${X(r[0])} ${Y(r[1])}`).join(''), fill: 'none', stroke: col, 'stroke-width': 2 })); for (const r of q) { const d = el('circle', { cx: X(r[0]), cy: Y(r[1]), r: 4, fill: col }); d.append(el('title', {}, `Said ${(r[0] * 100).toFixed(0)}%, happened ${(r[1] * 100).toFixed(0)}% of ${r[2]} times`)); svg.append(d); } svg.append(el('circle', { cx: X(0.03), cy: Y(0.96 - i * 0.07), r: 4, fill: col })); svg.append(el('text', { x: X(0.06), y: Y(0.96 - i * 0.07) + 5, class: 'k' }, name)); });
  host.replaceChildren(svg);
}

export function drawStorms(host, ev) {
  const small = host.clientWidth < 700, W = small ? 700 : 1360, H = small ? 330 : 280, b = H - 40, S = ev.storms, a = Date.UTC(2023, 0) / 1000, z = Date.UTC(2027, 0) / 1000, X = (t) => 60 + ((t - a) / (z - a)) * (W - 74), Y = (m) => b - (m / 180) * (b - 14), fs = small ? 'font-size:22px' : '';
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Warning time before each strong storm' });
  for (const m of [0, 60, 120, 180]) { svg.append(el('line', { x1: 60, x2: W - 14, y1: Y(m), y2: Y(m), stroke: RULE })); svg.append(el('text', { x: 50, y: Y(m) + 5, 'text-anchor': 'end', style: fs }, m ? `${m / 60} h${m === 180 ? "+" : ""}` : "0")); }
  for (const y of [2023, 2024, 2025, 2026]) svg.append(el('text', { x: X(Date.UTC(y, 0) / 1000), y: H - 4, style: fs }, y));
  for (const s of S) { const r = 4 + (s.peak - 6.6) * 2.4, x = X(s.t), q = s.lead === null, d = el('circle', { cx: x, cy: q ? b + 9 : Y(s.lead), r, fill: q ? 'none' : RED, stroke: q ? INK : '#fff', 'stroke-width': q ? 1.6 : 0.8, 'fill-opacity': 0.85 }); if (!q) svg.append(el('line', { x1: x, x2: x, y1: b, y2: Y(s.lead) + r, stroke: RED, 'stroke-opacity': 0.5 })); d.append(el('title', {}, `${new Date(s.t * 1000).toUTCString().slice(5, 22)} UT, peak ${s.peak.toFixed(1)}, ${q ? 'no warning' : s.lead + ' minutes ahead'}`)); svg.append(d); }
  host.replaceChildren(svg);
}
