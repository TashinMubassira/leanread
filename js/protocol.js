// Study protocol logic that does not touch the DOM (unit-tested).

import { CONFIG } from './config.js';
import { POLICY_NAMES } from './policies.js';

// All 6 orders of the 3 conditions (full counterbalancing). Participant n gets
// order (n − 1) mod 6, so every condition appears equally often in every
// position once the number of participants is a multiple of 6.
export const ORDERS = [
  ['static', 'continuous', 'discrete'],
  ['static', 'discrete', 'continuous'],
  ['continuous', 'static', 'discrete'],
  ['continuous', 'discrete', 'static'],
  ['discrete', 'static', 'continuous'],
  ['discrete', 'continuous', 'static'],
];

export function orderFor(participantNumber) {
  const n = Math.max(1, Math.floor(participantNumber));
  return ORDERS[(n - 1) % ORDERS.length];
}

export function isValidOrder(order) {
  return order.length === POLICY_NAMES.length && POLICY_NAMES.every((p) => order.includes(p));
}

// Posture cue shown at time `elapsedMs` into a reading trial.
export function postureCueAt(elapsedMs, cycle = CONFIG.study.postureCycle, segmentMs = CONFIG.study.postureSegmentMs) {
  const i = Math.floor(elapsedMs / segmentMs) % cycle.length;
  return { cue: cycle[i], index: Math.floor(elapsedMs / segmentMs), remainingMs: segmentMs - (elapsedMs % segmentMs) };
}

// Detects compensatory posture changes: the participant moves closer than the
// posture they were asked to hold (e.g. leans in again during a "lean back"
// cue), presumably to read. A grace period after each new cue lets people
// actually reach the instructed posture first.
export class CompensatoryDetector {
  constructor(calibration, { holdMs = CONFIG.study.compensatoryHoldMs, graceMs = 4000 } = {}) {
    this.th = calibration.thresholds;
    this.holdMs = holdMs;
    this.graceMs = graceMs;
    this.reset();
  }

  reset() {
    this.cue = null;
    this.cueSince = 0;
    this.belowSince = null;
    this.counted = false;
    this.count = 0;
  }

  lowerBound(cue) {
    if (cue === 'back') return this.th.midFar;
    if (cue === 'upright') return this.th.nearMid;
    return -Infinity; // 'in': moving closer is what was asked
  }

  // Returns true exactly once per compensatory episode.
  update(r, cue, tMs) {
    if (cue !== this.cue) {
      this.cue = cue;
      this.cueSince = tMs;
      this.belowSince = null;
      this.counted = false;
    }
    if (!Number.isFinite(r) || tMs - this.cueSince < this.graceMs) return false;
    if (r < this.lowerBound(cue)) {
      if (this.belowSince === null) this.belowSince = tMs;
      if (!this.counted && tMs - this.belowSince >= this.holdMs) {
        this.counted = true;
        this.count += 1;
        return true;
      }
    } else {
      this.belowSince = null;
      this.counted = false;
    }
    return false;
  }
}
