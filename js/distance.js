// Turns raw apparent eye distance (pixels) into a relative viewing distance.
//
// Apparent size is inversely proportional to distance (pinhole camera), so
//   r = iodAtCalibration / iodNow
// r = 1 at the calibrated upright posture, r > 1 when leaning back, r < 1 when
// leaning in. No camera intrinsics are needed, which is why LeanRead works with
// any built-in webcam.

import { CONFIG } from './config.js';
import { OneEuroFilter, median } from './filters.js';

export function interOcularPx(landmarks, width, height) {
  const a = landmarks[CONFIG.landmarks.leftEyeOuter];
  const b = landmarks[CONFIG.landmarks.rightEyeOuter];
  if (!a || !b) return NaN;
  const dx = (a.x - b.x) * width;
  const dy = (a.y - b.y) * height;
  // MediaPipe z uses roughly the same scale as x; including it reduces the
  // shrinkage caused by turning the head (yaw).
  const dz = ((a.z ?? 0) - (b.z ?? 0)) * width;
  return Math.hypot(dx, dy, dz);
}

// Calibration model built from the three captured postures.
export class Calibration {
  constructor({ iodRef = null, near = CONFIG.calibration.defaultNear, far = CONFIG.calibration.defaultFar } = {}) {
    this.iodRef = iodRef; // pixels at the upright posture
    this.near = near; // relative distance when leaning in (< 1)
    this.far = far; // relative distance when leaning back (> 1)
  }

  get isReady() {
    return Number.isFinite(this.iodRef) && this.iodRef > 0;
  }

  relative(iodPx) {
    if (!this.isReady || !Number.isFinite(iodPx) || iodPx <= 0) return NaN;
    return this.iodRef / iodPx;
  }

  // Thresholds between postures, as geometric means (distance is a ratio scale).
  get thresholds() {
    return {
      nearMid: Math.sqrt(this.near * 1),
      midFar: Math.sqrt(1 * this.far),
    };
  }

  // Text scale that keeps the text's visual angle constant at each posture.
  get levels() {
    const { min, max } = CONFIG.scaleLimits;
    const clamp = (v) => Math.min(max, Math.max(min, v));
    return { near: clamp(this.near), mid: 1, far: clamp(this.far) };
  }

  // Sanity-fix calibrations where postures were not distinct enough.
  static fromCaptures(iodUpright, iodNear, iodFar) {
    const cal = new Calibration({ iodRef: iodUpright });
    if (Number.isFinite(iodNear)) {
      const n = iodUpright / iodNear;
      if (n < 0.95) cal.near = n;
    }
    if (Number.isFinite(iodFar)) {
      const f = iodUpright / iodFar;
      if (f > 1.05) cal.far = f;
    }
    return cal;
  }

  toJSON() {
    return { iodRef: this.iodRef, near: this.near, far: this.far };
  }
}

// Streams raw IOD samples, outputs a smoothed relative distance.
export class DistanceEstimator {
  constructor(calibration = new Calibration()) {
    this.calibration = calibration;
    this.filter = new OneEuroFilter(CONFIG.oneEuro);
    this.raw = NaN;
    this.relative = NaN;
    this.lastFaceT = -Infinity;
  }

  setCalibration(cal) {
    this.calibration = cal;
    this.filter.reset();
  }

  // Returns the smoothed relative distance (or the last good value).
  push(iodPx, tMs) {
    this.raw = iodPx;
    if (!Number.isFinite(iodPx)) return this.relative;
    this.lastFaceT = tMs;
    const r = this.calibration.relative(iodPx);
    if (Number.isFinite(r)) this.relative = this.filter.filter(r, tMs);
    return this.relative;
  }

  faceVisible(tMs) {
    return tMs - this.lastFaceT < CONFIG.faceLostMs;
  }
}

// Collects raw IOD samples for a fixed time window and returns their median.
export class CaptureWindow {
  constructor(durationMs) {
    this.durationMs = durationMs;
    this.samples = [];
    this.startT = null;
  }
  push(iodPx, tMs) {
    if (this.startT === null) this.startT = tMs;
    if (Number.isFinite(iodPx)) this.samples.push(iodPx);
    return this.progress(tMs);
  }
  progress(tMs) {
    return this.startT === null ? 0 : Math.min(1, (tMs - this.startT) / this.durationMs);
  }
  get value() {
    return median(this.samples);
  }
}
