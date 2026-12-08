// LeanRead application entry point: routing, the sensing → policy → typography
// pipeline, camera setup, calibration and the live demo.

import { CONFIG } from './config.js';
import { FaceTracker } from './camera.js';
import { SimulatedTracker } from './simulator.js';
import { Calibration, DistanceEstimator, CaptureWindow } from './distance.js';
import { createPolicy, POLICY_NAMES } from './policies.js';
import { TextController } from './typography.js';
import { SessionLogger, downloadJSON } from './logger.js';
import { StudyController } from './study.js';
import { PASSAGES, PRACTICE } from '../data/passages.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const video = $('#video');
const overlay = $('#overlay');
overlay.width = CONFIG.camera.width;
overlay.height = CONFIG.camera.height;

// Shared application state.
export const app = {
  tracker: null,
  estimator: new DistanceEstimator(),
  calibration: null,
  baseSizePx: CONFIG.typography.baseSizePx,
  policyName: 'continuous',
  demoPolicy: null,
  policy: null, // policy currently driving `text`
  text: null, // TextController currently receiving policy output
  policyState: '–',
  r: NaN,
  lastSample: null,
  sampleListeners: new Set(),
  zoomHandler: null, // set by the active screen; receives 'in' | 'out' | 'reset'
  screen: 'home',
};

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '') || 'home';
  const [name, query] = h.split('?');
  return { name, params: new URLSearchParams(query || '') };
}

export function go(path) {
  location.hash = `#/${path}`;
}

function route() {
  const { name, params } = parseHash();
  if (name === 'calibrate' && !app.tracker) return go(`setup?next=${params.get('next') || 'demo'}`);
  if (name === 'demo' && !app.tracker) return go('setup?next=demo');
  if (name === 'demo' && !app.calibration) return go('calibrate?next=demo');
  show(name in screens ? name : 'home', params);
}

const screens = {
  home: enterHome,
  setup: enterSetup,
  calibrate: enterCalibrate,
  demo: enterDemo,
  study: () => study.enter(),
};

function show(name, params) {
  app.screen = name;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
  // Screens that do not adapt text release the pipeline.
  app.text = null;
  app.policy = null;
  app.zoomHandler = null;
  screens[name](params);
  updateSimPanel();
}

export function mountCamera(slotName) {
  const slot = $(`[data-cam-slot="${slotName}"]`);
  if (!slot) return;
  if (app.tracker?.kind === 'camera') slot.append(video);
  slot.append(overlay);
}

// ---------------------------------------------------------------------------
// Sensing pipeline: tracker sample → distance → policy → text size
// ---------------------------------------------------------------------------

let activeCapture = null; // { key, win, onProgress, onDone }

function onSample(s) {
  app.lastSample = s;
  if (activeCapture) {
    const p = activeCapture.win.push(s.iod, s.t);
    activeCapture.onProgress(p);
    if (p >= 1) {
      const c = activeCapture;
      activeCapture = null;
      c.onDone(c.win);
    }
  }
  if (!app.calibration) return;
  const r = app.estimator.push(s.iod, s.t);
  app.r = r;
  if (app.policy && app.text) {
    const out = app.policy.update(r, s.t);
    app.policyState = out.state;
    app.text.setScale(out.scale);
  }
  for (const cb of app.sampleListeners) cb(r, s.t, s);
}

async function attachTracker(tracker, statusEl) {
  app.tracker?.stop();
  app.tracker = null;
  try {
    await tracker.start((msg) => (statusEl.textContent = msg));
  } catch (err) {
    console.error(err);
    statusEl.textContent =
      err?.name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow it in the browser’s address bar, or use the simulator.'
        : `Could not start face tracking (${err?.message || err}). Check your internet connection, or use the simulator.`;
    return false;
  }
  app.tracker = tracker;
  tracker.onSample(onSample);
  // The estimator must be re-anchored to this source's pixel scale.
  app.calibration = null;
  app.estimator = new DistanceEstimator();
  return true;
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

function enterHome() {
  const recovered = SessionLogger.recover();
  $('#recover-box').hidden = !recovered;
}

$('#btn-recover').addEventListener('click', () => {
  const data = SessionLogger.recover();
  if (data) downloadJSON(data, `leanread_recovered_${data.meta?.participant || 'session'}.json`);
});

// ---------------------------------------------------------------------------
// Camera setup
// ---------------------------------------------------------------------------

let setupNext = 'demo';

function enterSetup(params) {
  setupNext = params.get('next') || setupNext;
  mountCamera('setup');
  $('#btn-setup-next').disabled = !app.tracker;
  if (app.tracker) $('#setup-status').textContent = app.tracker.kind === 'camera' ? 'Camera running.' : 'Simulator running.';
}

$('#btn-start-camera').addEventListener('click', async () => {
  const btn = $('#btn-start-camera');
  btn.disabled = true;
  const ok = await attachTracker(new FaceTracker(video), $('#setup-status'));
  btn.disabled = false;
  mountCamera('setup');
  $('#btn-setup-next').disabled = !ok;
  updateSimPanel();
});

$('#btn-start-sim').addEventListener('click', async () => {
  const ok = await attachTracker(new SimulatedTracker(), $('#setup-status'));
  mountCamera('setup');
  $('#btn-setup-next').disabled = !ok;
  updateSimPanel();
});

$('#btn-setup-next').addEventListener('click', () => go(`calibrate?next=${setupNext}`));

// ---------------------------------------------------------------------------
// Calibration
// ---------------------------------------------------------------------------

let calibNext = 'demo';
let captures = {};

function enterCalibrate(params) {
  calibNext = params.get('next') || 'demo';
  captures = {};
  activeCapture = null;
  $$('.calib-step').forEach((el) => {
    el.classList.remove('done');
    $('.progress span', el).style.width = '0';
  });
  $$('[data-capture]').forEach((b) => (b.disabled = false));
  $('#btn-calib-done').disabled = true;
  $('#calib-summary').textContent = '';
  setBaseSize(app.baseSizePx);
  mountCamera('calibrate');
}

function setBaseSize(px) {
  app.baseSizePx = Math.min(32, Math.max(12, px));
  $('#base-size-label').textContent = `${app.baseSizePx} px`;
  $('#base-size-sample').style.fontSize = `${app.baseSizePx}px`;
}

$('#btn-base-down').addEventListener('click', () => setBaseSize(app.baseSizePx - 1));
$('#btn-base-up').addEventListener('click', () => setBaseSize(app.baseSizePx + 1));

$$('[data-capture]').forEach((btn) =>
  btn.addEventListener('click', () => {
    if (activeCapture) return;
    const key = btn.dataset.capture;
    const step = $(`.calib-step[data-step="${key}"]`);
    const bar = $('.progress span', step);
    btn.disabled = true;
    activeCapture = {
      key,
      win: new CaptureWindow(CONFIG.calibration.captureMs),
      onProgress: (p) => (bar.style.width = `${Math.round(p * 100)}%`),
      onDone: (win) => {
        btn.disabled = false;
        if (win.samples.length < 10) {
          bar.style.width = '0';
          $('#calib-summary').textContent = 'No face was detected during the capture. Make sure your face is visible and try again.';
          return;
        }
        captures[key] = win.value;
        step.classList.add('done');
        btn.textContent = 'Recapture';
        $('#btn-calib-done').disabled = !captures.upright;
        describeCalibration();
      },
    };
  }),
);

function describeCalibration() {
  if (!captures.upright) return;
  const cal = Calibration.fromCaptures(captures.upright, captures.near, captures.far);
  const notes = [];
  if (captures.near && cal.near === CONFIG.calibration.defaultNear) notes.push('lean-in posture was too close to upright, so a default is used');
  if (captures.far && cal.far === CONFIG.calibration.defaultFar) notes.push('lean-back posture was too close to upright, so a default is used');
  $('#calib-summary').textContent =
    `Lean in = ${cal.near.toFixed(2)}×, upright = 1.00×, lean back = ${cal.far.toFixed(2)}× of the upright distance.` +
    (notes.length ? ` Note: ${notes.join('; ')}.` : '');
}

$('#btn-calib-done').addEventListener('click', () => {
  const cal = Calibration.fromCaptures(captures.upright, captures.near, captures.far);
  app.calibration = cal;
  app.estimator.setCalibration(cal);
  app.demoPolicy = createPolicy(app.policyName, cal);
  demoText.setBaseSize(app.baseSizePx);
  go(calibNext);
});

// ---------------------------------------------------------------------------
// Live demo
// ---------------------------------------------------------------------------

const demoContent = $('#demo-content');
demoContent.innerHTML = [PRACTICE, ...PASSAGES]
  .map((p) => `<h2>${p.title}</h2>${p.paragraphs.map((t) => `<p>${t}</p>`).join('')}`)
  .join('');
const demoText = new TextController($('#demo-pane'), demoContent, { baseSizePx: app.baseSizePx });

function enterDemo() {
  mountCamera('demo');
  if (!app.demoPolicy) app.demoPolicy = createPolicy(app.policyName, app.calibration);
  app.policy = app.demoPolicy;
  app.text = demoText;
  app.zoomHandler = (dir) => demoText.zoom(dir);
  syncPolicyButtons();
}

function setDemoPolicy(name) {
  app.policyName = name;
  app.demoPolicy = createPolicy(name, app.calibration);
  if (app.screen === 'demo') app.policy = app.demoPolicy;
  if (name === 'static') demoText.setScale(1);
  syncPolicyButtons();
}

function syncPolicyButtons() {
  $$('#policy-switch button').forEach((b) => {
    const on = b.dataset.policy === app.policyName;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', on);
  });
}

$$('#policy-switch button').forEach((b) => b.addEventListener('click', () => setDemoPolicy(b.dataset.policy)));
$$('#screen-demo [data-zoom]').forEach((b) => b.addEventListener('click', () => demoText.zoom(b.dataset.zoom)));
$('#opt-anchoring').addEventListener('change', (e) => (demoText.anchoring = e.target.checked));
$('#opt-anchor-line').addEventListener('change', (e) => ($('#demo-anchor-line').hidden = !e.target.checked));

// ---------------------------------------------------------------------------
// Keyboard & wheel: in-app zoom instead of browser zoom (so it can be logged)
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  if ((e.ctrlKey || e.metaKey) && app.zoomHandler) {
    const dir = { '=': 'in', '+': 'in', '-': 'out', _: 'out', 0: 'reset' }[e.key];
    if (dir) {
      e.preventDefault();
      app.zoomHandler(dir);
      return;
    }
  }
  if (app.screen === 'demo' && !typing && ['1', '2', '3'].includes(e.key)) {
    setDemoPolicy(POLICY_NAMES[Number(e.key) - 1]);
  }
});

let lastWheelZoom = 0;
window.addEventListener(
  'wheel',
  (e) => {
    if (!(e.ctrlKey || e.metaKey) || !app.zoomHandler) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelZoom < 150) return;
    lastWheelZoom = now;
    app.zoomHandler(e.deltaY < 0 ? 'in' : 'out');
  },
  { passive: false },
);

// ---------------------------------------------------------------------------
// Simulator panel
// ---------------------------------------------------------------------------

// Shown only where the simulated posture matters (not on forms).
function updateSimPanel() {
  const sim = app.tracker?.kind === 'simulator';
  const where = ['setup', 'calibrate', 'demo'].includes(app.screen) || (app.screen === 'study' && study?.currentView === 'read');
  $('#sim-panel').hidden = !sim || !where;
}

$('#sim-slider').addEventListener('input', (e) => app.tracker?.setRelative?.(Number(e.target.value)));

// ---------------------------------------------------------------------------
// Render loop: readouts, gauge, sparkline, camera overlay, status pills
// ---------------------------------------------------------------------------

const history = [];
const HISTORY_MS = 20000;
const sparkCtx = $('#sparkline').getContext('2d');
const overlayCtx = overlay.getContext('2d');
const R_MIN = 0.6;
const R_MAX = 2.0;
const pos = (r) => Math.min(100, Math.max(0, ((r - R_MIN) / (R_MAX - R_MIN)) * 100));
let lastHistoryT = 0;

function render(now) {
  requestAnimationFrame(render);
  renderStatus(now);
  renderOverlay();
  if (app.screen === 'calibrate') renderCalibrateLive();
  if (app.screen === 'demo') renderDemo(now);
}
requestAnimationFrame(render);

function renderStatus(now) {
  const tp = $('#status-tracker');
  const fp = $('#status-face');
  if (!app.tracker) {
    tp.textContent = 'Camera off';
    tp.className = 'pill pill-off';
    fp.hidden = true;
    return;
  }
  tp.textContent = app.tracker.kind === 'camera' ? 'Camera on' : 'Simulator';
  tp.className = 'pill pill-on';
  const visible = app.lastSample && Number.isFinite(app.lastSample.iod) && now - app.lastSample.t < CONFIG.faceLostMs;
  fp.hidden = false;
  fp.textContent = visible ? 'Face tracked' : 'No face';
  fp.className = `pill ${visible ? 'pill-on' : 'pill-warn'}`;
  if (app.tracker.kind === 'simulator') $('#sim-value').textContent = `${app.tracker.relative.toFixed(2)}×`;
  if (app.tracker.kind === 'simulator') $('#sim-slider').value = app.tracker.relative;
}

function renderOverlay() {
  const ctx = overlayCtx;
  const { width: w, height: h } = overlay;
  ctx.clearRect(0, 0, w, h);
  const s = app.lastSample;
  if (!app.tracker || !s) return;
  if (app.tracker.kind === 'simulator') {
    // Cartoon face whose size shrinks as the simulated user leans back.
    const r = app.tracker.relative;
    ctx.fillStyle = '#0f1a28';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2b4a6f';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 110 / r, 0, Math.PI * 2);
    ctx.fill();
    drawEyes(ctx, w / 2 - 45 / r, h / 2 - 20 / r, w / 2 + 45 / r, h / 2 - 20 / r);
    return;
  }
  if (!s.landmarks) return;
  ctx.fillStyle = 'rgba(242,180,138,0.55)';
  for (let i = 0; i < s.landmarks.length; i += 3) {
    const p = s.landmarks[i];
    ctx.fillRect(p.x * w - 1, p.y * h - 1, 2, 2);
  }
  const a = s.landmarks[CONFIG.landmarks.leftEyeOuter];
  const b = s.landmarks[CONFIG.landmarks.rightEyeOuter];
  drawEyes(ctx, a.x * w, a.y * h, b.x * w, b.y * h);
}

function drawEyes(ctx, x1, y1, x2, y2) {
  ctx.strokeStyle = '#d9692a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const [x, y] of [[x1, y1], [x2, y2]]) {
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function renderCalibrateLive() {
  const s = app.lastSample;
  const el = $('#calib-live');
  if (!s || !Number.isFinite(s.iod)) el.textContent = 'no face';
  else if (captures.upright) el.textContent = `${(captures.upright / s.iod).toFixed(2)}×`;
  else el.textContent = `eye distance ${s.iod.toFixed(0)} px`;
}

function zoneLabel(r) {
  if (!Number.isFinite(r) || !app.calibration) return '–';
  const { nearMid, midFar } = app.calibration.thresholds;
  return r < nearMid ? 'Near' : r > midFar ? 'Far' : 'Mid';
}

function renderDemo(now) {
  const r = app.r;
  const px = demoText.sizePx;
  $('#ro-distance').textContent = Number.isFinite(r) ? `${r.toFixed(2)}×` : '–';
  $('#ro-zone').textContent = zoneLabel(r);
  $('#ro-size').textContent = `${px} px`;
  $('#demo-font').textContent = `${px} px · ${app.policyName}`;

  if (app.calibration) {
    const { nearMid, midFar } = app.calibration.thresholds;
    const zones = $$('#gauge .gauge-zone');
    zones[0].style.width = `${pos(nearMid)}%`;
    zones[1].style.width = `${pos(midFar) - pos(nearMid)}%`;
    zones[2].style.width = `${100 - pos(midFar)}%`;
  }
  if (Number.isFinite(r)) $('#gauge .gauge-marker').style.left = `${pos(r)}%`;

  if (now - lastHistoryT > 50) {
    lastHistoryT = now;
    history.push({ t: now, r, scale: px / app.baseSizePx });
    while (history.length && now - history[0].t > HISTORY_MS) history.shift();
  }
  drawSparkline(now);
}

function drawSparkline(now) {
  const c = sparkCtx.canvas;
  const { width: w, height: h } = c;
  sparkCtx.clearRect(0, 0, w, h);
  const y = (v) => h - 8 - ((Math.min(R_MAX, Math.max(R_MIN, v)) - R_MIN) / (R_MAX - R_MIN)) * (h - 16);
  const x = (t) => w - ((now - t) / HISTORY_MS) * w;
  sparkCtx.strokeStyle = '#e4dfd5';
  sparkCtx.lineWidth = 2;
  sparkCtx.beginPath();
  sparkCtx.moveTo(0, y(1));
  sparkCtx.lineTo(w, y(1));
  sparkCtx.stroke();
  for (const [key, color] of [['r', '#18263a'], ['scale', '#d9692a']]) {
    sparkCtx.strokeStyle = color;
    sparkCtx.lineWidth = 4;
    sparkCtx.beginPath();
    let started = false;
    for (const pt of history) {
      if (!Number.isFinite(pt[key])) continue;
      if (!started) sparkCtx.moveTo(x(pt.t), y(pt[key]));
      else sparkCtx.lineTo(x(pt.t), y(pt[key]));
      started = true;
    }
    sparkCtx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Study
// ---------------------------------------------------------------------------

const study = new StudyController(app, { go, mountCamera, updateSimPanel });

window.addEventListener('hashchange', route);
route();

// Exposed for debugging in the browser console.
window.leanread = { app, study };
