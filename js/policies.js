// Adaptation policies: map a smoothed relative distance r to a text scale.
// They are pure (no DOM), so the same code runs in the browser, in the unit
// tests and in the offline simulation (analysis/simulate.mjs).

import { CONFIG } from './config.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Baseline: text never changes size.
export class StaticPolicy {
  constructor() {
    this.name = 'static';
  }
  reset() {}
  update() {
    return { scale: 1, state: 'static' };
  }
}

// Continuous: scale follows distance smoothly (scale ≈ r keeps the visual angle
// of the text constant). A deadband ignores small sways and a rate limit keeps
// changes gradual.
export class ContinuousPolicy {
  constructor({ calibration, ...opts } = {}) {
    this.name = 'continuous';
    this.opts = { ...CONFIG.continuous, ...opts };
    const lv = calibration ? calibration.levels : { near: CONFIG.scaleLimits.min, far: CONFIG.scaleLimits.max };
    // Continuous may go a little beyond the calibrated lean-back posture.
    this.min = lv.near;
    this.max = Math.min(CONFIG.scaleLimits.max, lv.far * 1.2);
    this.reset();
  }

  reset() {
    this.scale = 1;
    this.moving = false;
    this.lastT = null;
  }

  target(r) {
    return clamp(r, this.min, this.max);
  }

  update(r, tMs) {
    const dt = this.lastT === null ? 0 : Math.max(0, (tMs - this.lastT) / 1000);
    this.lastT = tMs;
    if (!Number.isFinite(r)) return { scale: this.scale, state: 'continuous' };

    const target = this.target(r);
    const relErr = Math.abs(target - this.scale) / this.scale;
    if (!this.moving && relErr > this.opts.deadband) this.moving = true;
    if (this.moving) {
      const maxStep = this.opts.maxRatePerSec * dt;
      const step = clamp(target - this.scale, -maxStep, maxStep);
      this.scale += step;
      if (Math.abs(target - this.scale) / this.scale < this.opts.settleEpsilon) this.moving = false;
    }
    return { scale: this.scale, state: 'continuous' };
  }
}

// Discrete: three viewing-distance states (near / mid / far), each with a fixed
// scale. Hysteresis around thresholds and a dwell time prevent flicker.
export class DiscretePolicy {
  constructor({ calibration, ...opts } = {}) {
    this.name = 'discrete';
    this.opts = { ...CONFIG.discrete, ...opts };
    const th = calibration ? calibration.thresholds : { nearMid: Math.sqrt(0.8), midFar: Math.sqrt(1.35) };
    const lv = calibration ? calibration.levels : { near: 0.8, mid: 1, far: 1.35 };
    this.thresholds = th;
    this.levels = lv;
    this.reset();
  }

  reset() {
    this.state = 'mid';
    this.pending = null;
    this.pendingSince = 0;
  }

  // Which state r belongs to, given the current state (hysteresis).
  classify(r) {
    const h = this.opts.hysteresis;
    const { nearMid, midFar } = this.thresholds;
    switch (this.state) {
      case 'near':
        if (r > midFar * (1 + h)) return 'far';
        return r > nearMid * (1 + h) ? 'mid' : 'near';
      case 'far':
        if (r < nearMid * (1 - h)) return 'near';
        return r < midFar * (1 - h) ? 'mid' : 'far';
      default:
        if (r < nearMid * (1 - h)) return 'near';
        if (r > midFar * (1 + h)) return 'far';
        return 'mid';
    }
  }

  update(r, tMs) {
    if (Number.isFinite(r)) {
      const candidate = this.classify(r);
      if (candidate === this.state) {
        this.pending = null;
      } else if (candidate !== this.pending) {
        this.pending = candidate;
        this.pendingSince = tMs;
      } else if (tMs - this.pendingSince >= this.opts.dwellMs) {
        this.state = candidate;
        this.pending = null;
      }
    }
    return { scale: this.levels[this.state], state: this.state };
  }
}

export function createPolicy(name, calibration) {
  switch (name) {
    case 'continuous':
      return new ContinuousPolicy({ calibration });
    case 'discrete':
      return new DiscretePolicy({ calibration });
    default:
      return new StaticPolicy();
  }
}

export const POLICY_NAMES = ['static', 'continuous', 'discrete'];
