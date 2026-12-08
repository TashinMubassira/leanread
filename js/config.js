// Central place for every tunable constant in LeanRead.
// Values are documented so they can be reported in the paper.

export const CONFIG = {
  // ---- Face tracking -------------------------------------------------------
  mediapipe: {
    bundleUrl: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs',
    wasmRoot: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm',
    modelUrl: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  },
  camera: { width: 640, height: 480, targetFps: 30 },
  // Outer eye corners in the MediaPipe 478-point face mesh.
  landmarks: { leftEyeOuter: 33, rightEyeOuter: 263 },
  faceLostMs: 1500, // hold the last value this long before reporting "no face"

  // ---- Smoothing (One Euro filter, Casiez et al., CHI 2012) ----------------
  oneEuro: { minCutoff: 0.8, beta: 0.4, dCutoff: 1.0 },

  // ---- Calibration ---------------------------------------------------------
  calibration: {
    captureMs: 2000, // how long each posture is sampled
    // Used when the user skips the near / far steps.
    defaultNear: 0.8,
    defaultFar: 1.35,
  },

  // ---- Typography ----------------------------------------------------------
  typography: {
    baseSizePx: 18, // upright, comfortable size (participant can change it)
    minSizePx: 12,
    maxSizePx: 56,
    quantumPx: 0.5, // sizes are rounded to this step to avoid sub-pixel reflow
    anchorRatio: 0.33, // reading anchor: 1/3 down the reading pane
    manualStep: 1.1, // one A+/A− press multiplies the size by this
  },

  // ---- Adaptation policies -------------------------------------------------
  continuous: {
    deadband: 0.04, // ignore relative changes smaller than 4 %
    maxRatePerSec: 0.5, // scale may change by at most 0.5× per second
    settleEpsilon: 0.01, // stop moving when within 1 % of target
  },
  discrete: {
    hysteresis: 0.04, // ±4 % band around each threshold
    dwellMs: 700, // a new state must persist this long before switching
  },
  scaleLimits: { min: 0.8, max: 2.4 },

  // ---- Study ---------------------------------------------------------------
  study: {
    postureCycle: ['upright', 'back', 'in', 'back', 'upright', 'back', 'in', 'back'],
    postureSegmentMs: 20000,
    minReadingMs: 20000, // "Done reading" unlocks after this
    compensatoryHoldMs: 1000, // leaning in during a "lean back" cue for ≥1 s counts once
    sampleEveryMs: 100, // distance/size samples logged at 10 Hz
  },
};
