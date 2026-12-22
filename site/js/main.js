import { loadModel, LEVELS } from './model.js';
import { live, bundled, moment, bzAt } from './feed.js';
import { createScene } from './scene.js';
import { drawTimeline, drawSkill, drawReliability, drawStorms, LEVEL } from './chart.js';

const $ = (id) => document.getElementById(id), pct = (p) => (p < 0.01 ? '<1%' : p > 0.99 ? '>99%' : `${Math.round(p * 100)}%`), HZ = [1, 3, 6], NAME = ['minor', 'moderate', 'strong', 'severe'];
const RATIO = [2, 3, 5, 7, 10, 20, 50], ROLES = {
  farm: { name: 'Farm on RTK guidance', li: 2, h: 1, r: 2, go: 'Hold guided planting and spraying', no: 'Carry on with guided work', why: 'Finish the pass, then check your position against a known mark before you trust the guidance line again.', calm: 'Centimetre guidance is unlikely to be disturbed by a storm in this window.',
    cite: ['NOAA lists intermittent satellite-navigation problems from G3 and degraded navigation for hours at G4. During the May 2024 storm guidance failed at corn planting time; a Kansas State University working paper puts the Midwest loss between $70 million and $1.7 billion.', [['NOAA scales', 'https://www.spaceweather.gov/noaa-scales-explanation'], ['Kansas State study', 'https://agmanager.info/sites/default/files/pdf/Gannon_Corn_03-05-25.pdf']]] },
  grid: { name: 'Power grid control room', li: 2, h: 1, r: 5, go: 'Start your storm procedure', no: 'Run the normal schedule', why: 'Keep reactive reserves, put off switching that weakens voltage support, and watch transformer neutral current.', calm: 'No reason from space weather to delay switching or maintenance in this window.',
    cite: ['NOAA: from G3 voltage corrections may be needed and some protection devices raise false alarms; at G4 widespread voltage control problems are possible.', [['NOAA scales', 'https://www.spaceweather.gov/noaa-scales-explanation']]] },
  radio: { name: 'HF radio at high latitude', li: 1, h: 1, r: 2, go: 'Agree a backup channel now', no: 'HF is worth using', why: 'Pass critical traffic early and settle on a satellite or lower-latitude route with the other station.', calm: 'A geomagnetic storm is unlikely to close the path in this window. Solar flares can still black out HF without notice; this tool does not predict them.',
    cite: ['NOAA: HF can fade at higher latitudes from G2, is intermittent at G3 and sporadic at G4.', [['NOAA scales', 'https://www.spaceweather.gov/noaa-scales-explanation']]] },
  sky: { name: 'Watching for aurora', li: 1, h: 2, r: 1, go: 'Get to a dark sky', no: 'Stay in tonight', why: 'Look towards the pole, away from town lights. The best minutes often come in bursts, so give it an hour.', calm: 'Nothing beyond the usual polar oval is likely in this window.',
    cite: ['NOAA: aurora has been seen as low as New York and Idaho at G2, and as low as Illinois and Oregon at G3. You also need darkness and a clear sky, which this tool does not check.', [['NOAA scales', 'https://www.spaceweather.gov/noaa-scales-explanation']]] },
};
const S = { model: null, ev: null, s: null, cache: new Map(), t: 0, role: 'farm', li: 2, ri: 2, scene: null, probs: [], playing: false, busy: 0 };
const REPLAY = [['sample', 'Saved sample']], stamp = (t) => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UT', clock = (t) => new Date(t * 1000).toISOString().slice(11, 16);

// ------------------------------------------------------------------ data
async function choose(id, opts = {}) {
  const job = ++S.busy; stop(); $('feed').textContent = id === 'live' ? 'Reading the spacecraft…' : 'Opening the record…';
  try {
    let s = id === 'live' ? null : S.cache.get(id);
    if (!s) { s = id === 'live' ? await live() : await bundled(id === 'sample' ? 'sample.json' : `storm-${id}.json`, id === 'sample' ? 'sample' : 'replay'); if (id !== 'live') S.cache.set(id, s); }
    if (job !== S.busy) return; use(s, id, opts);
  } catch (e) {
    if (job !== S.busy) return; console.info('feed:', e.message);
    if (id === 'live') { await choose('sample', { offline: true }); } else { $('feed').innerHTML = '<b>That record did not load.</b> Check the connection and pick it again.'; }
  }
}
function use(s, id, { offline, keep } = {}) {
  S.s = s; S.id = id; S.offline = offline; const li = S.li; for (const b of $('src').children) b.setAttribute('aria-pressed', b.dataset.id === id);
  S.probs = []; for (let t = Math.ceil(s.from / 1800) * 1800; t <= s.to; t += 1800) { const m = moment(s, S.model, t); if (!m.stale) S.probs.push({ t, P: m.P }); }
  s.pw = []; for (let t = s.from; t < s.to + 3600; t += 300) s.pw.push({ t, b: bzAt(s, t) });
  const end = s.to + (s.mode === 'replay' ? 0 : 3600 * 3); s.end = end; const r = $('scrub'); r.min = s.from; r.max = end; r.value = keep ? S.t : s.start ?? s.to;
  if (s.mode === 'replay') { const k = S.probs.find((q) => q.P[1][2] >= 0.2) ?? S.probs[S.probs.length >> 1]; r.value = k.t; }
  S.t = Math.min(+r.value, s.to); feedLine(); render(); S.li = li;
}
function feedLine() {
  const s = S.s, f = $('feed'), lead = S.idx.find((x) => x.id === S.id)?.lead ?? null, late = Math.round((Date.now() / 1000 - s.measuredTo) / 60);
  if (s.mode === 'live') f.innerHTML = late > 20 ? `<b>Live feed is ${late} minutes behind.</b> NOAA has not sent newer wind.` : `<b>Live from NOAA,</b> last wind ${clock(s.measuredTo - 60)} UT`;
  else if (s.mode === 'sample') f.innerHTML = (S.offline ? '<b>NOAA cannot be reached.</b> ' : '') + `Saved sample from ${stamp(s.to)}, not current`;
  else f.innerHTML = `<b>Replay.</b> Data as broadcast, not used in training. ${lead === null ? 'G3 began without a warning' : `G3 was warned of ${lead} min ahead`}`;
}

// ------------------------------------------------------------------ one moment on screen
function headline(m) {
  const p = m.P[1], top = [3, 2, 1, 0].find((g) => p[g] >= 0.5), may = [3, 2, 1, 0].find((g) => p[g] >= 0.2), now = kpNow();
  if (m.stale) return ['No solar wind data at this moment', 'The spacecraft feed has a gap, so there is no forecast to give. Use the official NOAA forecast until it returns.'];
  const wind = `Wind ${Number.isFinite(m.v) ? Math.round(m.v) + ' km/s' : 'speed missing'}, field ${Math.abs(m.bz).toFixed(0)} nT ${m.bz < 0 ? 'southward' : 'northward'}${Number.isFinite(m.f.t_bzmin) && m.f.t_bzmin < m.bz - 4 ? `, ${Math.abs(m.f.t_bzmin).toFixed(0)} nT southward on its way` : ''}. ${now}`;
  if (top !== undefined) return [`${['Minor', 'Moderate', 'Strong', 'Severe'][top]} storm likely within 3 hours`, wind];
  if (may !== undefined) return [`${['Minor', 'Moderate', 'Strong', 'Severe'][may]} storm possible within 3 hours`, wind];
  return [p[0] < 0.05 ? 'Quiet for the next 3 hours' : 'Probably quiet for the next 3 hours', wind];
}
function kpNow() { const s = S.s, k = [...s.kp].filter(([t]) => t + 10800 + 1800 <= S.t).at(-1); return k ? `Last 3-hour Kp was ${k[1].toFixed(1)}.` : ''; }

function render() {
  const s = S.s; if (!s) return; const m = moment(s, S.model, S.t), role = ROLES[S.role], act = 1 / RATIO[S.ri], h = role.h; S.m = m;
  const [a, b] = headline(m); if ($('headline').textContent !== a) $('headline').textContent = a; $('sub').textContent = b;
  $('odds').tBodies[0].innerHTML = LEVELS.map((g, i) => `<tr${i === S.li ? ' class="pick"' : ''}><th scope="row">${g} ${NAME[i]}</th>${HZ.map((_, j) => (m.stale ? '<td>no data</td>' : `<td>${pct(m.P[j][i])}<i style="width:${(m.P[j][i] * 100).toFixed(1)}%"></i></td>`)).join('')}</tr>`).join('');
  if (!m.stale) { const peak = Math.min(Math.max(m.score[1], 0), 9); S.scene.set({ wind: m.wind, bz: Number.isFinite(m.bz) ? m.bz : 0, p: Number.isFinite(m.p) ? m.p : 2, unix: S.t, kp: peak }); }
  const r0 = S.scene.state.want?.r0 ?? 10; $('noteL').innerHTML = `<b>Wind already measured, not here yet</b>${m.f.t_minutes ? `${m.f.t_minutes} minutes of it. Red filings point south, the direction that lets energy in.` : 'None at this moment.'}`;
  $('noteR').innerHTML = r0 < 6.6 ? `<b>Shield pushed inside satellite orbit</b>${r0.toFixed(1)} Earth radii at noon; TV and weather satellites sit at 6.6.` : `<b>Earth's magnetic shield</b>${r0.toFixed(1)} Earth radii at noon. The ring marks satellites at 6.6.`;
  $('clock').textContent = stamp(S.t); $('scrub').setAttribute('aria-valuetext', `${stamp(S.t)}, chance of ${LEVELS[S.li]} or more within ${HZ[h]} hours ${pct(m.P[h][S.li])}`);
  const bars = s.hp ? [...s.hp].map(([t, v]) => ({ t, dt: 1800, v })) : [...s.kp].map(([t, v]) => ({ t, dt: 10800, v }));
  drawTimeline($('chart'), { from: s.from, end: s.end, t: S.t, seenTo: S.t + m.f.t_minutes * 60, probs: S.probs.map((q) => ({ t: q.t, p: q.P[h][S.li] })), act, level: LEVELS[S.li], li: S.li, hz: HZ[h], field: s.pw, bars: bars.filter((q) => q.t >= s.from && q.t < s.end), barName: s.hp ? 'Hp30 index' : 'Kp index', hidden: false });
  after(); decide(m, role, act, h);
}
function after() {
  const s = S.s, e = $('after'); if (!s.hp) { const o = s.official.filter((q) => q.t + 10800 > S.t).slice(0, 8); e.innerHTML = s.mode === 'live' && o.length ? `NOAA's own forecast for the next 24 hours peaks at Kp ${Math.max(...o.map((q) => q.kp)).toFixed(1)}. <a href="https://www.swpc.noaa.gov/products/3-day-forecast">See the official forecast</a>` : s.mode === 'sample' ? 'This is a stored day, kept so the tool can be tried without a connection. Try a past storm too.' : ''; return; }
  const w = [...s.hp].filter(([t]) => t >= S.t && t < S.t + 6 * 3600), hit = w.find(([, v]) => v >= LEVEL[S.li]), mx = Math.max(...w.map((x) => x[1])), on = s.hp.get(Math.floor(S.t / 1800) * 1800 - 1800) >= LEVEL[S.li];
  e.textContent = !w.length ? '' : on ? `Looking back, activity was already at ${LEVELS[S.li]} in the half hour before this moment. The peak over the next 6 hours was Hp30 ${mx.toFixed(1)}.` : hit ? `What happened next: ${LEVELS[S.li]} was reached ${hit[0] - S.t < 1800 ? 'within the half hour' : `${Math.floor((hit[0] - S.t) / 3600)} h ${String(Math.round(((hit[0] - S.t) % 3600) / 60)).padStart(2, '0')} min later`}. The 6-hour peak was Hp30 ${mx.toFixed(1)}.` : `What happened next: ${LEVELS[S.li]} was not reached in 6 hours. The peak was Hp30 ${mx.toFixed(1)}.`;
}
function decide(m, role, act, h) {
  const p = m.P[h][S.li], go = !m.stale && p >= act; $('call').textContent = m.stale ? 'No data, no advice' : go ? role.go : role.no; $('call').classList.toggle('go', go);
  $('callWhy').textContent = m.stale ? 'Use the official forecast until the feed returns.' : `The chance of ${LEVELS[S.li]} or more within ${HZ[h]} hours is ${pct(p)}, ${go ? 'at or above' : 'below'} your line of ${Math.round(act * 100)}%. ${go ? role.why : role.calm}`;
  $('ratioV').textContent = `${RATIO[S.ri]} times`; $('ratio').setAttribute('aria-valuetext', `${RATIO[S.ri]} times`); $('costWhy').textContent = `So it pays to act from ${Math.round(act * 100)}% up. Dearer misses mean earlier and more frequent stops.`;
  $('cite').innerHTML = `${role.cite[0]} ${role.cite[1].map(([n, u]) => `<a href="${u}">${n}</a>`).join(', ')}`;
  if (!S.ev) return; const ti = S.ev.thresholds.reduce((b, x, i) => (Math.abs(x - act) < Math.abs(S.ev.thresholds[b] - act) ? i : b), 0), r = S.ev.table[`${h}${S.li}`][ti];
  $('rec').innerHTML = `<div><dt>storms of ${LEVELS[S.li]} or more warned of by the time they began</dt><dd>${r.hit} of ${r.storms}</dd></div><div><dt>median warning before the level was reached</dt><dd>${r.lead === null ? 'none' : r.lead >= 60 ? `${Math.floor(r.lead / 60)} h ${String(Math.round(r.lead % 60)).padStart(2, '0')}` : `${Math.round(r.lead)} min`}</dd></div><div><dt>needless stops a year</dt><dd>${Math.round(r.falseYear)}</dd></div>`;
  $('recNote').textContent = `At a line of ${Math.round(S.ev.thresholds[ti] * 100)}%, on ACE data as broadcast, ${S.ev.test.start} to ${S.ev.test.aceEnd}. A storm counts as warned if the line was crossed no later than the half hour in which the level was reached, and within the hour before. ${r.near} of the ${r.false} needless stops still saw ${S.li ? LEVELS[S.li - 1] : 'Kp 4-'} activity.`;
}

// ------------------------------------------------------------------ controls
function stop() { S.playing = false; clearInterval(S.timer); $('play').setAttribute('aria-pressed', 'false'); $('play').lastElementChild.textContent = 'Play'; $('play').querySelector('path').setAttribute('d', 'M5 3l12 7-12 7z'); }
function play() {
  if (S.playing) return stop(); if (!S.s) return; if (S.t >= S.s.to - 300) S.t = S.s.from; S.playing = true; $('play').setAttribute('aria-pressed', 'true'); $('play').lastElementChild.textContent = 'Pause'; $('play').querySelector('path').setAttribute('d', 'M4 3h4v14H4zM12 3h4v14h-4z');
  S.timer = setInterval(() => { S.t += 600; if (S.t >= S.s.to) { S.t = S.s.to; stop(); } $('scrub').value = S.t; render(); }, 110);
}
function role(id) { S.role = id; S.li = ROLES[id].li; S.ri = ROLES[id].r; $('ratio').value = S.ri; for (const b of $('roles').children) b.setAttribute('aria-pressed', b.dataset.id === id); render(); }

function evidence() {
  const e = S.ev, q = (k, h, g) => e.skill.ace[k][h * 4 + g], n = e.table['12'][0].storms, big = e.storms.filter((s) => s.peak >= 9), t = e.table['12'][e.thresholds.indexOf(0.2)];
  $('recIntro').textContent = `Every number here comes from ${e.test.aceRows.toLocaleString('en')} half-hourly forecasts made from ACE data as it was broadcast, with its noise and gaps. The split and the rules were written down before the first training run.`;
  $('skillC').innerHTML = `Skill at 3 hours, compared with others <span>1 is perfect, 0 is no better than quoting the long-term average. Whisker: 95% interval.</span>`; drawSkill($('skill'), e); drawReliability($('rel'), e);
  $('stripC').innerHTML = `Every strong storm (G3 or more) in the test, and how early the warning came <span>Line at 20% within 3 hours: ${t.hit} of ${n} warned. Open circles: ${n - t.hit} storms that began without a warning, ${e.storms.filter((s) => s.lead === null && s.peak >= 7.66).length} of them severe, May 2024 included. ${t.late} of the ${n - t.hit} got one late, before the peak. Larger means stronger.</span>`; drawStorms($('strip'), e);
  const o = e.noaa, row = (g) => `<tr><th scope="row">Kp storm level G${g} or more</th><td>${o['G' + g].cases}</td><td>${o['G' + g].noaaHits}</td><td>${o['G' + g].ourHits}</td></tr>`;
  $('noaa').innerHTML = `<h3>Next to NOAA's daily forecast</h3><table><thead><tr><th scope="col">Same evening, same 3 hours</th><th scope="col">Cases</th><th scope="col">NOAA caught</th><th scope="col">Southward caught</th></tr></thead><tbody>${row(1)}${row(2)}</tbody></table><p>${o.days} evenings. Both issued about ${o.issued} for official Kp at ${o.window}, with the same number of warnings allowed (${o.G1.noaaWarnings} and ${o.G2.noaaWarnings}). NOAA's product covers three days ahead and was not built for this short window; its forecasters see eruptions days before they reach the spacecraft, which this model cannot.</p>`;
  $('howP').textContent = `Three sets of ${S.model.meta.horizons[0].trees.length} small decision trees, trained here on ${(S.model.meta.rows / 1000).toFixed(0)},000 half hours, estimate the peak of the half-hourly Hp30 index 1, 3 and 6 hours ahead. They run in this page.`;
  $('limits').innerHTML = [`It sees only wind that has reached the spacecraft. For a storm two days out, use NOAA's watch.`, `Skill falls with time: ${q('model', 0, 0).bss.toFixed(2)} at 1 hour, ${q('model', 2, 0).bss.toFixed(2)} at 6 hours for G1.`, `${n - t.hit} of ${n} strong storms in the test, and ${e.storms.filter((s) => s.lead === null && s.peak >= 7.66).length} of the ${e.storms.filter((s) => s.peak >= 7.66).length} severe ones, began without a warning at the 20% line. A sudden shock can lift activity in the same half hour it arrives.`, `The strongest storms are the hardest. ${big.filter((s) => s.lead === null).length} of the ${big.length} that reached Hp30 9 began without a warning${big.some((s) => s.lead === 0) ? '; the other was caught only as it began' : ''}.`, `Extreme storms are rare. ${q('model', 1, 3).n} half hours of G4 in the test come from only ${e.table['13'][0].storms} separate episodes, so those odds are the least certain. At G4 skill at 3 hours is ${q('model', 1, 3).bss.toFixed(2)}, against ${q('newell', 1, 3).bss.toFixed(2)} for the published wind formula: ${q('model', 1, 3).bss - q('newell', 1, 3).bss < 0.05 ? 'no clear gain' : 'a gain, but from few storms'}. G5 is not predicted.`, `Kp and Dst used in the test are archived series; live values are first estimates. Without them skill at 3 hours for G1 is ${q('noindex', 1, 0).bss.toFixed(2)} instead of ${q('model', 1, 0).bss.toFixed(2)}.`, `Two corrections came after the first scoring of the test years: a rounding bug and a shorter averaging time for wind speed, picked on the older years. All scores are in the repository.`, `The index is global. Effects on one field, line or radio path depend on place, local time and equipment.`, `ACE's broadcast density ran low in some years, so in replays the shield edge can be drawn slightly too far out.`, `Filings inside the shield show a textbook dipole fitted to the boundary, for orientation. The boundary and everything outside are computed from data.`].map((x) => `<li>${x}</li>`).join('');
}

async function start() {
  try { S.scene = createScene($('gl'), $('ov'), { no3d: new URLSearchParams(location.search).has('flat') }); } catch (e) { console.info('scene:', e.message); const c = $('gl').cloneNode(); $('gl').replaceWith(c); S.scene = createScene(c, $('ov'), { no3d: true }); }
  const [m, idx, ev] = await Promise.all([loadModel(), fetch('data/storms.json').then((r) => r.json()), fetch('data/eval.json').then((r) => r.json()).catch(() => null)]); S.model = m; S.ev = ev; S.idx = idx;
  $('src').innerHTML = [['live', 'Live now'], ...idx.map((x) => [x.id, x.title]), ...REPLAY].map(([i, n]) => `<button type="button" data-id="${i}" aria-pressed="false">${n}</button>`).join(''); $('src').onclick = (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.id); };
  $('roles').innerHTML = Object.entries(ROLES).map(([i, r]) => `<button type="button" data-id="${i}" aria-pressed="${i === S.role}">${r.name}</button>`).join(''); $('roles').onclick = (e) => { const b = e.target.closest('button'); if (b) role(b.dataset.id); };
  $('ratio').max = RATIO.length - 1; $('ratio').value = S.ri; $('ratio').oninput = (e) => { S.ri = +e.target.value; render(); };
  $('scrub').oninput = (e) => { stop(); S.t = Math.min(+e.target.value, S.s.to); e.target.value = S.t; render(); }; $('play').onclick = play;
  $('ov').onkeydown = (e) => { const k = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key]; if (k) { e.preventDefault(); S.scene.turn(...k); } };
  if (ev) evidence(); new ResizeObserver(() => { if (S.s) render(); }).observe($('tl')); document.fonts?.ready.then(() => { S.scene.redraw(); if (S.s) render(); });
  const want = new URLSearchParams(location.search).get('show') || 'live'; await choose(want); setInterval(() => { if (S.id === 'live' && !S.playing && S.t >= S.s.to - 60 && !document.hidden) choose('live'); }, 300000);
}
start().catch((e) => { console.error(e); $('headline').textContent = 'The model did not load'; $('sub').textContent = 'Reload the page. If it fails again, use the official NOAA forecast linked below.'; });
window.southward = S;
