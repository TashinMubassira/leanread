// Unit tests for the DOM-free core. Run with: npm test  (or node --test tests/)
import test from 'node:test';
import assert from 'node:assert/strict';

import { OneEuroFilter, median } from '../js/filters.js';
import { Calibration, DistanceEstimator, CaptureWindow, interOcularPx } from '../js/distance.js';
import { StaticPolicy, ContinuousPolicy, DiscretePolicy, createPolicy } from '../js/policies.js';
import { ORDERS, orderFor, isValidOrder, postureCueAt, CompensatoryDetector } from '../js/protocol.js';
import { PASSAGES, wordCount } from '../data/passages.js';
import { susScore } from '../data/questionnaire.js';

const cal = new Calibration({ iodRef: 100, near: 0.8, far: 1.4 });

// Feed a policy a constant r for `ms` milliseconds at 30 Hz.
function hold(policy, r, ms, t0 = 0) {
  let out;
  let t = t0;
  for (; t <= t0 + ms; t += 33) out = policy.update(r, t);
  return { out, t };
}

test('median', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.ok(Number.isNaN(median([])));
});

test('One Euro filter removes jitter and converges to a step', () => {
  const f = new OneEuroFilter({ minCutoff: 0.8, beta: 0.4 });
  let y;
  let maxDev = 0;
  for (let i = 0; i < 300; i++) {
    y = f.filter(1 + (i % 2 ? 0.03 : -0.03), i * 33);
    if (i > 30) maxDev = Math.max(maxDev, Math.abs(y - 1));
  }
  assert.ok(maxDev < 0.015, `jitter should be reduced, got ${maxDev}`);
  for (let i = 300; i < 400; i++) y = f.filter(1.4, i * 33);
  assert.ok(Math.abs(y - 1.4) < 0.01, `should converge to step, got ${y}`);
});

test('interOcularPx uses pixel geometry', () => {
  const lm = [];
  lm[33] = { x: 0.4, y: 0.5, z: 0 };
  lm[263] = { x: 0.6, y: 0.5, z: 0 };
  assert.ok(Math.abs(interOcularPx(lm, 640, 480) - 128) < 1e-9);
});

test('relative distance is inverse of apparent size', () => {
  assert.equal(cal.relative(100), 1);
  assert.equal(cal.relative(50), 2);
  assert.ok(Number.isNaN(new Calibration().relative(50)));
});

test('calibration thresholds sit between postures', () => {
  const { nearMid, midFar } = cal.thresholds;
  assert.ok(nearMid > 0.8 && nearMid < 1);
  assert.ok(midFar > 1 && midFar < 1.4);
});

test('calibration falls back to defaults when postures are not distinct', () => {
  const c = Calibration.fromCaptures(100, 99, 101);
  assert.equal(c.near, 0.8);
  assert.equal(c.far, 1.35);
  const d = Calibration.fromCaptures(100, 125, 70);
  assert.equal(d.near, 0.8);
  assert.ok(Math.abs(d.far - 100 / 70) < 1e-9);
});

test('DistanceEstimator holds last value when face is lost', () => {
  const est = new DistanceEstimator(cal);
  for (let t = 0; t < 2000; t += 33) est.push(80, t);
  const before = est.relative;
  assert.equal(est.push(NaN, 2100), before);
  assert.ok(est.faceVisible(2100));
  assert.ok(!est.faceVisible(5000));
});

test('CaptureWindow returns median over its duration', () => {
  const w = new CaptureWindow(1000);
  let p = 0;
  for (let t = 0; p < 1; t += 100) p = w.push(t === 300 ? 999 : 100, t);
  assert.equal(w.value, 100);
});

test('static policy never changes scale', () => {
  const p = new StaticPolicy();
  assert.equal(p.update(2, 0).scale, 1);
});

test('continuous policy ignores small sway (deadband)', () => {
  const p = new ContinuousPolicy({ calibration: cal });
  const { out } = hold(p, 1.03, 3000);
  assert.equal(out.scale, 1);
});

test('continuous policy follows a lean back, rate-limited', () => {
  const p = new ContinuousPolicy({ calibration: cal });
  const after200 = hold(p, 1.4, 200);
  assert.ok(after200.out.scale < 1.15, 'should not jump instantly');
  const { out } = hold(p, 1.4, 3000, after200.t);
  assert.ok(Math.abs(out.scale - 1.4) < 0.02, `should settle near 1.4, got ${out.scale}`);
});

test('continuous policy clamps to its range', () => {
  const p = new ContinuousPolicy({ calibration: cal });
  assert.ok(hold(p, 5, 10000).out.scale <= 1.4 * 1.2 + 1e-9);
  const q = new ContinuousPolicy({ calibration: cal });
  assert.ok(hold(q, 0.3, 10000).out.scale >= 0.8 - 1e-9);
});

test('discrete policy needs dwell time before switching', () => {
  const p = new DiscretePolicy({ calibration: cal });
  assert.equal(hold(p, 1.4, 400).out.state, 'mid');
  assert.equal(hold(p, 1.4, 1000).out.state, 'far');
});

test('discrete policy hysteresis prevents flicker at the threshold', () => {
  const p = new DiscretePolicy({ calibration: cal });
  const th = p.thresholds.midFar;
  let t = 0;
  let switches = 0;
  let prev = 'mid';
  for (let i = 0; i < 600; i++, t += 33) {
    const r = th * (1 + 0.02 * Math.sin(i / 3)); // oscillates ±2 % around the threshold
    const s = p.update(r, t).state;
    if (s !== prev) switches++;
    prev = s;
  }
  assert.equal(switches, 0);
});

test('discrete policy returns calibrated levels', () => {
  const p = new DiscretePolicy({ calibration: cal });
  assert.equal(hold(p, 1.5, 2000).out.scale, 1.4);
  assert.equal(hold(p, 0.7, 2000, 3000).out.scale, 0.8);
});

test('createPolicy maps names', () => {
  assert.equal(createPolicy('continuous', cal).name, 'continuous');
  assert.equal(createPolicy('discrete', cal).name, 'discrete');
  assert.equal(createPolicy('anything', cal).name, 'static');
});

test('counterbalancing: 6 distinct orders, each condition once per position', () => {
  assert.equal(new Set(ORDERS.map((o) => o.join())).size, 6);
  ORDERS.forEach((o) => assert.ok(isValidOrder(o)));
  for (let pos = 0; pos < 3; pos++) {
    const counts = {};
    ORDERS.forEach((o) => (counts[o[pos]] = (counts[o[pos]] || 0) + 1));
    assert.deepEqual(Object.values(counts), [2, 2, 2]);
  }
  assert.deepEqual(orderFor(1), orderFor(7));
});

test('posture cue schedule cycles', () => {
  assert.equal(postureCueAt(0).cue, 'upright');
  assert.equal(postureCueAt(20000).cue, 'back');
  assert.equal(postureCueAt(40000).cue, 'in');
});

test('compensatory detector counts sustained lean-in during a lean-back cue once', () => {
  const d = new CompensatoryDetector(cal, { holdMs: 1000, graceMs: 2000 });
  let n = 0;
  for (let t = 0; t < 3000; t += 33) n += d.update(1.4, 'back', t); // complying
  for (let t = 3000; t < 6000; t += 33) n += d.update(1.0, 'back', t); // leans in for 3 s
  assert.equal(n, 1);
  for (let t = 6000; t < 7000; t += 33) n += d.update(1.4, 'back', t);
  for (let t = 7000; t < 9000; t += 33) n += d.update(0.9, 'back', t);
  assert.equal(n, 2);
});

test('compensatory detector ignores grace period and "lean in" cues', () => {
  const d = new CompensatoryDetector(cal, { holdMs: 500, graceMs: 4000 });
  let n = 0;
  for (let t = 0; t < 3900; t += 33) n += d.update(1.0, 'back', t);
  for (let t = 4000; t < 9000; t += 33) n += d.update(0.7, 'in', t);
  assert.equal(n, 0);
});

test('passages are comparable in length and have valid questions', () => {
  const counts = PASSAGES.map(wordCount);
  assert.ok(Math.max(...counts) - Math.min(...counts) < 60, `word counts ${counts}`);
  for (const p of PASSAGES) {
    assert.equal(p.questions.length, 3);
    p.questions.forEach((q) => assert.ok(q.answer >= 0 && q.answer < q.options.length));
  }
});

test('SUS scoring', () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  assert.equal(susScore([3, 3]), null);
});
