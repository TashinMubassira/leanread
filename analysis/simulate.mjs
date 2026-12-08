// Technical evaluation: runs the exact browser pipeline (One Euro filter +
// policies, imported from ../js) on synthetic posture traces and measures how
// each adaptation policy trades responsiveness against visual stability.
//
// This is a simulation, not participant data. Traces follow the study's
// posture-cue schedule with randomized posture depths, transition speeds,
// postural sway, landmark noise and face-tracking dropouts.
//
// Usage: node analysis/simulate.mjs [runs=40] [seed=518]
// Output: analysis/output/simulation_runs.csv, simulation_summary.csv,
//         simulation_trace.csv, simulation_results.md

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../js/config.js';
import { Calibration, DistanceEstimator } from '../js/distance.js';
import { StaticPolicy, ContinuousPolicy, DiscretePolicy } from '../js/policies.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'output');
const RUNS = Number(process.argv[2] || 40);
const SEED = Number(process.argv[3] || 518);

const FPS = 30;
const DT = 1000 / FPS;
const SEGMENT_MS = CONFIG.study.postureSegmentMs;
const CYCLE = CONFIG.study.postureCycle;
const BASE_PX = CONFIG.typography.baseSizePx;
const SETTLE_MS = 3000; // after a posture transition, before "steady hold" starts
const EPISODE_GAP_MS = 500; // size changes closer than this form one episode

// ---- seeded randomness ------------------------------------------------------
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = mulberry32(SEED);
const uniform = (lo, hi) => lo + (hi - lo) * rand();
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

// ---- synthetic participant --------------------------------------------------
function makeParticipant() {
  return {
    near: uniform(0.74, 0.88),
    far: uniform(1.25, 1.55),
    transitionMs: uniform(1000, 2500),
    sway: [
      { amp: uniform(0.008, 0.02), hz: uniform(0.1, 0.25), ph: uniform(0, 6.28) },
      { amp: uniform(0.004, 0.012), hz: uniform(0.3, 0.6), ph: uniform(0, 6.28) },
    ],
    noiseSd: uniform(0.015, 0.035), // relative landmark noise per frame
    dropout: uniform(0.0, 0.03), // fraction of frames with no face
  };
}

function postureValue(p, cue) {
  return cue === 'back' ? p.far : cue === 'in' ? p.near : 1;
}

// True relative distance over time: smooth (cosine) transitions between cues.
function trueDistance(p, tMs) {
  const seg = Math.floor(tMs / SEGMENT_MS);
  const inSeg = tMs - seg * SEGMENT_MS;
  const cur = postureValue(p, CYCLE[seg % CYCLE.length]);
  const prev = seg === 0 ? 1 : postureValue(p, CYCLE[(seg - 1) % CYCLE.length]);
  const k = Math.min(1, inSeg / p.transitionMs);
  const base = prev + (cur - prev) * (0.5 - 0.5 * Math.cos(Math.PI * k));
  const sway = p.sway.reduce((s, w) => s + w.amp * Math.sin(2 * Math.PI * w.hz * (tMs / 1000) + w.ph), 0);
  return base * (1 + sway);
}

// ---- policies under test (main conditions + ablations) ---------------------
function makePolicies(cal) {
  return {
    static: new StaticPolicy(),
    continuous: new ContinuousPolicy({ calibration: cal }),
    discrete: new DiscretePolicy({ calibration: cal }),
    // Ablations: what the design choices buy.
    continuous_no_deadband: new ContinuousPolicy({ calibration: cal, deadband: 0, maxRatePerSec: 100 }),
    discrete_no_hysteresis: new DiscretePolicy({ calibration: cal, hysteresis: 0, dwellMs: 0 }),
  };
}

const quantize = (scale) => {
  const { minSizePx, maxSizePx, quantumPx } = CONFIG.typography;
  const px = Math.min(maxSizePx, Math.max(minSizePx, BASE_PX * scale));
  return Math.round(px / quantumPx) * quantumPx;
};

// ---- one run -----------------------------------------------------------------
function runOnce(runIndex, keepTrace) {
  const p = makeParticipant();
  // Calibration measured with the same noise the tracker has (2 s medians ≈ small error).
  const cal = new Calibration({ iodRef: 100, near: p.near * (1 + 0.01 * gauss()), far: p.far * (1 + 0.01 * gauss()) });
  const smoothed = new DistanceEstimator(cal);
  const policies = makePolicies(cal);
  const names = Object.keys(policies);
  const totalMs = CYCLE.length * SEGMENT_MS;

  const st = Object.fromEntries(
    names.map((n) => [n, { px: BASE_PX, changes: [], absPx: 0, errSum: 0, legible: 0, n: 0, steadyChanges: 0, steadyMs: 0 }]),
  );
  const latencies = Object.fromEntries(names.map((n) => [n, []]));
  const trace = [];

  // Pending latency measurements per transition: { start, target, done }
  const pending = Object.fromEntries(names.map((n) => [n, null]));

  for (let t = 0; t <= totalMs; t += DT) {
    const seg = Math.floor(t / SEGMENT_MS);
    const inSeg = t - seg * SEGMENT_MS;
    const cue = CYCLE[seg % CYCLE.length];
    const rTrue = trueDistance(p, t);
    const visible = rand() >= p.dropout;
    const iod = visible ? 100 / (rTrue * (1 + p.noiseSd * gauss())) : NaN;
    const r = smoothed.push(iod, t);
    const steady = inSeg >= SETTLE_MS;
    const ideal = rTrue; // constant visual angle

    if (inSeg < DT && seg > 0) {
      for (const n of names) pending[n] = { start: t, target: postureValue(p, cue), done: false };
    }

    const row = keepTrace ? { t: Math.round(t), cue, rTrue: +rTrue.toFixed(4), rEst: Number.isFinite(r) ? +r.toFixed(4) : '' } : null;
    for (const n of names) {
      const s = st[n];
      const scale = policies[n].update(r, t).scale;
      const px = quantize(scale);
      if (px !== s.px) {
        s.changes.push(t);
        s.absPx += Math.abs(px - s.px);
        if (steady) s.steadyChanges += 1;
        s.px = px;
      }
      if (steady) s.steadyMs += DT;
      const effScale = px / BASE_PX;
      const err = Math.abs(effScale / ideal - 1);
      s.errSum += err;
      s.legible += err <= 0.15 ? 1 : 0;
      s.n += 1;
      const pend = pending[n];
      if (pend && !pend.done && Math.abs(effScale / pend.target - 1) <= 0.1) {
        latencies[n].push(t - pend.start);
        pend.done = true;
      }
      if (row) row[n] = px;
    }
    if (row) trace.push(row);
  }

  const rows = names.map((n) => {
    const s = st[n];
    const episodes = s.changes.reduce((acc, t, i) => acc + (i === 0 || t - s.changes[i - 1] > EPISODE_GAP_MS ? 1 : 0), 0);
    const minutes = totalMs / 60000;
    const lat = latencies[n];
    return {
      run: runIndex,
      policy: n,
      resize_events_per_min: s.changes.length / minutes,
      resize_episodes_per_min: episodes / minutes,
      steady_resizes_per_min: s.steadyChanges / (s.steadyMs / 60000),
      total_px_change: s.absPx,
      legibility_error_pct: (100 * s.errSum) / s.n,
      time_legible_pct: (100 * s.legible) / s.n,
      // Transitions where the policy never reached the target count as the remaining segment time.
      // Static never adapts, so latency is undefined for it.
      mean_latency_s: n !== 'static' && lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length / 1000 : NaN,
      transitions_reached_pct: (100 * lat.length) / (CYCLE.length - 1 - CYCLE.slice(1).filter((c, i) => c === CYCLE[i]).length),
    };
  });
  return { rows, trace };
}

// ---- run all, summarize ------------------------------------------------------
mkdirSync(OUT, { recursive: true });
const all = [];
let exampleTrace = null;
for (let i = 0; i < RUNS; i++) {
  const { rows, trace } = runOnce(i, i === 0);
  all.push(...rows);
  if (i === 0) exampleTrace = trace;
}

const metrics = Object.keys(all[0]).filter((k) => !['run', 'policy'].includes(k));
const toCsv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => (typeof r[c] === 'number' ? +r[c].toFixed(4) : r[c])).join(','))].join('\n');

writeFileSync(join(OUT, 'simulation_runs.csv'), toCsv(all, ['run', 'policy', ...metrics]));
writeFileSync(join(OUT, 'simulation_trace.csv'), toCsv(exampleTrace, Object.keys(exampleTrace[0])));

const policies = [...new Set(all.map((r) => r.policy))];
const summary = [];
for (const pol of policies) {
  const rs = all.filter((r) => r.policy === pol);
  const row = { policy: pol };
  for (const m of metrics) {
    const v = rs.map((r) => r[m]).filter(Number.isFinite);
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1));
    row[`${m}_mean`] = mean;
    row[`${m}_sd`] = sd;
  }
  summary.push(row);
}
writeFileSync(join(OUT, 'simulation_summary.csv'), toCsv(summary, Object.keys(summary[0])));

// ---- scenario B: holding still right at the mid/far boundary ---------------
// A reader half-reclined so that their distance sits on the zone threshold;
// this is where hysteresis and dwell time are supposed to matter.
function boundaryRun() {
  const p = makeParticipant();
  const cal = new Calibration({ iodRef: 100, near: p.near, far: p.far });
  const est = new DistanceEstimator(cal);
  const pols = makePolicies(cal);
  const names = Object.keys(pols);
  const hold = cal.thresholds.midFar;
  const ms = 60000;
  const px = Object.fromEntries(names.map((n) => [n, BASE_PX]));
  const changes = Object.fromEntries(names.map((n) => [n, 0]));
  for (let t = 0; t <= ms; t += DT) {
    const sway = p.sway.reduce((acc, w) => acc + w.amp * Math.sin(2 * Math.PI * w.hz * (t / 1000) + w.ph), 0);
    const rTrue = hold * (1 + sway);
    const iod = rand() >= p.dropout ? 100 / (rTrue * (1 + p.noiseSd * gauss())) : NaN;
    const r = est.push(iod, t);
    for (const n of names) {
      const q = quantize(pols[n].update(r, t).scale);
      if (t > 3000 && q !== px[n]) changes[n] += 1; // skip the first 3 s settling
      px[n] = q;
    }
  }
  return changes; // per minute, since the run lasts 60 s
}
const boundary = Object.fromEntries(policies.map((p) => [p, []]));
for (let i = 0; i < RUNS; i++) {
  const ch = boundaryRun();
  for (const p of policies) boundary[p].push(ch[p]);
}
const meanSd = (v) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1));
  return [m, sd];
};
writeFileSync(
  join(OUT, 'simulation_boundary.csv'),
  ['policy,resizes_per_min_mean,resizes_per_min_sd', ...policies.map((p) => [p, ...meanSd(boundary[p]).map((x) => +x.toFixed(3))].join(','))].join('\n'),
);

const fmt = (row, m, d = 1) => (Number.isFinite(row[`${m}_mean`]) ? `${row[`${m}_mean`].toFixed(d)} ± ${row[`${m}_sd`].toFixed(d)}` : 'n/a');
const md = [
  `# Simulation results (${RUNS} synthetic runs, seed ${SEED})`,
  '',
  'Mean ± SD across runs. Each run is a 160 s reading session following the study’s posture-cue schedule.',
  '',
  '| Policy | Resize events/min | Resize episodes/min | Resizes/min while holding still | Legibility error (%) | Time legible (%) | Latency to new posture (s) |',
  '|---|---|---|---|---|---|---|',
  ...summary.map(
    (r) =>
      `| ${r.policy} | ${fmt(r, 'resize_events_per_min')} | ${fmt(r, 'resize_episodes_per_min')} | ${fmt(r, 'steady_resizes_per_min', 2)} | ${fmt(r, 'legibility_error_pct')} | ${fmt(r, 'time_legible_pct')} | ${fmt(r, 'mean_latency_s', 2)} |`,
  ),
  '',
  '## Scenario B: holding still on the mid/far zone boundary (60 s)',
  '',
  '| Policy | Resizes per minute |',
  '|---|---|',
  ...policies.map((p) => {
    const [m, sd] = meanSd(boundary[p]);
    return `| ${p} | ${m.toFixed(1)} ± ${sd.toFixed(1)} |`;
  }),
  '',
  'Definitions: a resize event is any change of the rendered font size (0.5 px steps, i.e. one reflow). An episode groups events less than 0.5 s apart. “While holding still” counts events more than 3 s after a posture change. Legibility error is |rendered scale ÷ ideal scale − 1|, where the ideal scale keeps the text’s visual angle constant. Time legible is the share of time with error ≤ 15 %. Latency is the time from a posture cue until the text is within 10 % of the size ideal for the new posture; it includes the 1–2.5 s the simulated body takes to move, and is undefined for static.',
].join('\n');
writeFileSync(join(OUT, 'simulation_results.md'), md + '\n');
console.log(md);
