// User-study controller: participant setup, counterbalanced trials with
// posture cues, comprehension quiz, questionnaire, final ranking and logging.

import { CONFIG } from './config.js';
import { createPolicy } from './policies.js';
import { TextController } from './typography.js';
import { SessionLogger } from './logger.js';
import { orderFor, postureCueAt, CompensatoryDetector } from './protocol.js';
import { PASSAGES, PRACTICE, wordCount } from '../data/passages.js';
import { LIKERT, LIKERT_POINTS, LIKERT_ANCHORS, SUS, susScore } from '../data/questionnaire.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const PRACTICE_MS = 40000; // practice shows two posture cues
const PRACTICE_MIN_MS = 10000;

const CUES = {
  upright: { title: 'Sit upright', sub: 'Sit comfortably upright and keep reading.' },
  back: { title: 'Lean back', sub: 'Lean back in your chair and keep reading.' },
  in: { title: 'Lean in', sub: 'Lean in closer to the screen and keep reading.' },
};

// Small stick-figure icons for the posture cue banner.
function cueIcon(cue) {
  const torso = { upright: 'M18 34 L20 14', back: 'M18 34 L10 15', in: 'M18 34 L30 16' }[cue];
  const head = { upright: [21, 9], back: [8, 10], in: [33, 11] }[cue];
  return `<svg viewBox="0 0 54 40" width="54" height="40" aria-hidden="true">
    <path d="M40 34 L52 34 M48 34 L52 20" stroke="#cfd6e0" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="${torso}" stroke="#f2b48a" stroke-width="5" fill="none" stroke-linecap="round"/>
    <circle cx="${head[0]}" cy="${head[1]}" r="5" fill="#f2b48a"/>
    <path d="M18 34 L32 34 L32 39" stroke="#f2b48a" stroke-width="4" fill="none" stroke-linecap="round"/>
  </svg>`;
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

export class StudyController {
  constructor(app, { go, mountCamera, updateSimPanel }) {
    this.app = app;
    this.go = go;
    this.mountCamera = mountCamera;
    this.updateSimPanel = updateSimPanel;
    this.session = null;
    this.logger = null;
    this.lastLogger = null;
    this.text = new TextController($('#study-pane'), $('#study-content'));
    this.onSample = this.onSample.bind(this);
    this.bind();
  }

  // -------------------------------------------------------------------------
  bind() {
    const pnum = $('#pnum');
    const preview = () => {
      const n = Number(pnum.value);
      $('#order-preview').textContent = n >= 1 ? `Condition order for this participant: ${orderFor(n).join(' → ')} (shown to the participant as Interface 1, 2, 3).` : '';
    };
    pnum.addEventListener('input', preview);

    $('#study-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.createSession($('#pid').value.trim(), Number(pnum.value));
    });
    $('#btn-intro-start').addEventListener('click', () => this.startReading());
    $('#btn-done-reading').addEventListener('click', () => this.doneReading());
    $$('#screen-study [data-zoom]').forEach((b) => b.addEventListener('click', () => this.zoom(b.dataset.zoom)));
    $('#quiz-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitQuiz();
    });
    $('#survey-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitSurvey();
    });
    $('#final-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitFinal();
    });
    $('#btn-download-again').addEventListener('click', () => this.lastLogger?.download());
    $('#btn-next-participant').addEventListener('click', () => {
      $('#study-form').reset();
      $('#order-preview').textContent = '';
      this.view('start');
    });
  }

  view(name) {
    this.currentView = name;
    $$('#screen-study .study-view').forEach((v) => (v.hidden = v.dataset.view !== name));
    this.updateSimPanel();
  }

  // Called by the router every time #/study is shown.
  enter() {
    if (!this.session) return this.view(this.currentView === 'done' ? 'done' : 'start');
    if (this.session.stage === 'calibrating') {
      if (!this.app.calibration) return this.go('calibrate?next=study');
      this.recordCalibration();
      this.session.stage = 'trials';
      return this.showIntro(0);
    }
    if (this.currentView === 'read') this.resumeReading();
    else this.view(this.currentView);
  }

  // -------------------------------------------------------------------------
  createSession(pid, pnum) {
    const order = orderFor(pnum);
    this.session = {
      pid,
      pnum,
      order,
      stage: 'calibrating',
      index: 0,
      trials: [
        { practice: true, condition: 'static', passage: PRACTICE, label: 'Practice' },
        ...order.map((condition, i) => ({ practice: false, condition, passage: PASSAGES[i], label: `Interface ${i + 1}`, position: i + 1 })),
      ],
    };
    this.logger = new SessionLogger({ participant: pid, participantNumber: pnum, order, userAgent: navigator.userAgent });
    this.go(this.app.tracker ? 'calibrate?next=study' : 'setup?next=study');
  }

  recordCalibration() {
    Object.assign(this.logger.data.meta, {
      source: this.app.tracker.kind,
      calibration: this.app.calibration.toJSON(),
      thresholds: this.app.calibration.thresholds,
      levels: this.app.calibration.levels,
      baseSizePx: this.app.baseSizePx,
      config: CONFIG,
    });
  }

  showIntro(index) {
    this.session.index = index;
    const trial = this.session.trials[index];
    if (trial.practice) {
      $('#intro-eyebrow').textContent = 'Practice';
      $('#intro-title').textContent = 'First, a short practice';
    } else {
      $('#intro-eyebrow').textContent = `${trial.label} of 3`;
      $('#intro-title').textContent = `Reading with ${trial.label}`;
    }
    this.view('intro');
  }

  // -------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------
  startReading() {
    const app = this.app;
    const trial = this.session.trials[this.session.index];
    this.trial = trial;

    $('#study-content').innerHTML = `<h2>${trial.passage.title}</h2>${trial.passage.paragraphs.map((p) => `<p>${p}</p>`).join('')}`;
    $('#read-label').textContent = trial.label;
    this.view('read');
    this.text.manual = 1;
    this.text.policyScale = 1;
    this.text.setBaseSize(app.baseSizePx);
    $('#study-pane').scrollTop = 0;

    this.policy = createPolicy(trial.condition, app.calibration);
    app.policyState = this.policy.update(app.r, performance.now()).state;
    this.detector = new CompensatoryDetector(app.calibration);
    this.logger.startTrial({
      label: trial.label,
      condition: trial.condition,
      practice: trial.practice,
      position: trial.position ?? 0,
      passageId: trial.passage.id,
      words: wordCount(trial.passage),
      baseSizePx: app.baseSizePx,
    });
    this.readStart = performance.now();
    this.lastCue = null;
    this.ensureAudio();
    this.resumeReading();
  }

  // Connects the pipeline to this trial (also after navigating away and back).
  resumeReading() {
    const app = this.app;
    this.view('read');
    this.mountCamera('study');
    app.policy = this.policy;
    app.text = this.text;
    app.zoomHandler = (dir) => this.zoom(dir);
    app.sampleListeners.add(this.onSample);
    this.unsubText?.();
    this.unsubText = this.text.onChange((e) => this.onTextChange(e));
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), CONFIG.study.sampleEveryMs);
    this.updateSimPanel();
    this.tick();
  }

  stopReading() {
    clearInterval(this.timer);
    this.timer = null;
    this.app.sampleListeners.delete(this.onSample);
    this.unsubText?.();
    this.unsubText = null;
    this.app.text = null;
    this.app.policy = null;
    this.app.zoomHandler = null;
  }

  tick() {
    if (this.app.screen !== 'study' || this.currentView !== 'read') {
      // Navigated away mid-trial: pause the pipeline hooks but keep the trial.
      clearInterval(this.timer);
      this.app.sampleListeners.delete(this.onSample);
      return;
    }
    const elapsed = performance.now() - this.readStart;
    const { cue, remainingMs } = postureCueAt(elapsed);
    if (cue !== this.lastCue) {
      this.lastCue = cue;
      this.showCue(cue);
      this.logger.event('posture_cue', { cue });
    }
    $('#cue-bar').style.width = `${(remainingMs / CONFIG.study.postureSegmentMs) * 100}%`;

    const minMs = this.trial.practice ? PRACTICE_MIN_MS : CONFIG.study.minReadingMs;
    $('#btn-done-reading').disabled = elapsed < minMs;
    if (this.trial.practice && elapsed >= PRACTICE_MS) $('#btn-done-reading').classList.add('btn-pulse');

    this.logger.sample(this.app.r, this.text.sizePx, this.app.policyState, cue);
  }

  showCue(cue) {
    const c = CUES[cue];
    $('#cue-title').textContent = c.title;
    $('#cue-sub').textContent = c.sub;
    $('#cue-icon').innerHTML = cueIcon(cue);
    const el = $('#cue');
    el.classList.remove('flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('flash');
    this.chime();
  }

  onSample(r, t) {
    if (!this.lastCue) return;
    if (this.detector.update(r, this.lastCue, t)) this.logger.event('compensatory_lean', { cue: this.lastCue, r: +r.toFixed(3) });
  }

  zoom(dir) {
    if (this.currentView !== 'read') return;
    this.logger.event('manual_zoom', { dir });
    this.text.zoom(dir);
  }

  onTextChange(e) {
    this.logger.event('font_change', { px: e.px, prev: e.prev, cause: e.cause, state: this.app.policyState });
  }

  doneReading() {
    this.stopReading();
    this.logger.endReading();
    $('#btn-done-reading').classList.remove('btn-pulse');
    if (this.trial.practice) return this.showIntro(this.session.index + 1);
    this.renderQuiz();
    this.view('quiz');
  }

  // -------------------------------------------------------------------------
  // Comprehension quiz
  // -------------------------------------------------------------------------
  renderQuiz() {
    const qs = this.trial.passage.questions;
    $('#quiz-form').innerHTML =
      qs
        .map(
          (q, i) => `<div class="question"><fieldset><legend>${i + 1}. ${q.q}</legend>
        ${q.options.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}" required> ${o}</label>`).join('')}
      </fieldset></div>`,
        )
        .join('') + '<button class="btn btn-primary" type="submit">Next →</button>';
  }

  submitQuiz() {
    const qs = this.trial.passage.questions;
    const fd = new FormData($('#quiz-form'));
    const answers = qs.map((_, i) => Number(fd.get(`q${i}`)));
    const correct = answers.filter((a, i) => a === qs[i].answer).length;
    this.logger.setQuiz({ answers, correct, total: qs.length });
    this.renderSurvey();
    this.view('survey');
  }

  // -------------------------------------------------------------------------
  // Questionnaire (Likert + SUS)
  // -------------------------------------------------------------------------
  renderSurvey() {
    $('#survey-title').textContent = `About ${this.trial.label}`;
    const head = (n, anchors) =>
      `<thead><tr><th></th>${Array.from({ length: n }, (_, i) => `<th>${i === 0 ? anchors[0] : i === n - 1 ? anchors[1] : ''}<br>${i + 1}</th>`).join('')}</tr></thead>`;
    const row = (name, text, n) =>
      `<tr data-name="${name}"><td>${escapeHtml(text)}</td>${Array.from({ length: n }, (_, i) => `<td><input type="radio" name="${name}" value="${i + 1}" aria-label="${i + 1}"></td>`).join('')}</tr>`;
    $('#survey-form').innerHTML = `
      <p>How much do you agree with each statement about the interface you just used?</p>
      <table class="likert">${head(LIKERT_POINTS, LIKERT_ANCHORS)}<tbody>${LIKERT.map((it) => row(`lk_${it.id}`, it.text, LIKERT_POINTS)).join('')}</tbody></table>
      <p>System Usability Scale</p>
      <table class="likert">${head(5, ['Strongly disagree', 'Strongly agree'])}<tbody>${SUS.map((t, i) => row(`sus_${i}`, t, 5)).join('')}</tbody></table>
      <p id="survey-error" class="error" hidden>Please answer every statement.</p>
      <button class="btn btn-primary" type="submit">Next →</button>`;
  }

  submitSurvey() {
    const fd = new FormData($('#survey-form'));
    let missing = false;
    $$('#survey-form tr[data-name]').forEach((tr) => {
      const has = fd.get(tr.dataset.name) !== null;
      tr.classList.toggle('missing', !has);
      missing ||= !has;
    });
    $('#survey-error').hidden = !missing;
    if (missing) return;
    const likert = Object.fromEntries(LIKERT.map((it) => [it.id, Number(fd.get(`lk_${it.id}`))]));
    const sus = SUS.map((_, i) => Number(fd.get(`sus_${i}`)));
    this.logger.setSurvey({ likert, sus, susScore: susScore(sus) });

    const next = this.session.index + 1;
    if (next < this.session.trials.length) this.showIntro(next);
    else this.renderFinal();
  }

  // -------------------------------------------------------------------------
  // Final ranking
  // -------------------------------------------------------------------------
  renderFinal() {
    const labels = this.session.trials.filter((t) => !t.practice).map((t) => t.label);
    $$('#final-form select').forEach((sel) => {
      sel.innerHTML = `<option value="">Choose…</option>${labels.map((l) => `<option>${l}</option>`).join('')}`;
    });
    $('#rank-error').hidden = true;
    this.view('final');
  }

  submitFinal() {
    const fd = new FormData($('#final-form'));
    const ranked = ['rank1', 'rank2', 'rank3'].map((k) => fd.get(k));
    if (new Set(ranked).size !== 3 || ranked.includes('')) {
      $('#rank-error').hidden = false;
      return;
    }
    const byLabel = Object.fromEntries(this.session.trials.map((t) => [t.label, t.condition]));
    this.logger.finish({
      rankingLabels: ranked,
      ranking: ranked.map((l) => byLabel[l]),
      comments: (fd.get('comments') || '').toString(),
    });
    this.logger.download();
    this.renderSummary();
    $('#final-form').reset();
    this.lastLogger = this.logger;
    this.session = null;
    this.logger = null;
    this.view('done');
  }

  renderSummary() {
    const rows = this.logger.data.trials
      .filter((t) => !t.practice)
      .map((t) => {
        const zooms = t.events.filter((e) => e.type === 'manual_zoom').length;
        const leans = t.events.filter((e) => e.type === 'compensatory_lean').length;
        return `<li><b>${t.label}</b> (${t.condition}): ${(t.readingMs / 1000).toFixed(0)} s, quiz ${t.quiz?.correct}/${t.quiz?.total}, ${zooms} manual zooms, ${leans} compensatory leans, SUS ${t.survey?.susScore}</li>`;
      })
      .join('');
    $('#done-summary').innerHTML = `<p>Participant <b>${escapeHtml(this.session.pid)}</b></p><ul>${rows}</ul>`;
  }

  // -------------------------------------------------------------------------
  // Audio cue when the posture prompt changes
  // -------------------------------------------------------------------------
  ensureAudio() {
    try {
      this.audio ??= new AudioContext();
      this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  chime() {
    const ctx = this.audio;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }
}
