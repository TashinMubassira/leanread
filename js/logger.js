// Study data logging. Everything stays in the browser until the experimenter
// downloads it; a copy is autosaved to localStorage so a crash loses nothing.

const AUTOSAVE_KEY = 'leanread.session.autosave';

export class SessionLogger {
  constructor(meta) {
    this.data = { schema: 'leanread-session/1', meta: { ...meta, startedAt: new Date().toISOString() }, trials: [], final: null };
    this.trial = null;
    this.t0 = performance.now();
  }

  now() {
    return Math.round(performance.now() - this.t0);
  }

  startTrial(info) {
    this.trial = { ...info, startT: this.now(), endT: null, events: [], samples: [], quiz: null, survey: null };
    this.data.trials.push(this.trial);
    this.event('trial_start', info);
    return this.trial;
  }

  endReading() {
    if (!this.trial) return;
    this.trial.endT = this.now();
    this.trial.readingMs = this.trial.endT - this.trial.startT;
    this.event('reading_end');
    this.autosave();
  }

  event(type, data = {}) {
    if (!this.trial) return;
    this.trial.events.push({ t: this.now(), type, ...data });
  }

  // Compact sample row: [t, relativeDistance, fontPx, policyState, postureCue]
  sample(r, fontPx, state, cue) {
    if (!this.trial || this.trial.endT !== null) return;
    this.trial.samples.push([this.now(), Number.isFinite(r) ? +r.toFixed(4) : null, fontPx, state, cue]);
  }

  setQuiz(quiz) {
    if (this.trial) this.trial.quiz = quiz;
    this.autosave();
  }

  setSurvey(survey) {
    if (this.trial) this.trial.survey = survey;
    this.autosave();
  }

  finish(final) {
    this.data.final = final;
    this.data.meta.finishedAt = new Date().toISOString();
    this.autosave();
  }

  autosave() {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(this.data));
    } catch {
      /* storage full or blocked: download still works */
    }
  }

  download() {
    const id = this.data.meta.participant || 'session';
    const stamp = this.data.meta.startedAt.replace(/[:.]/g, '-');
    downloadJSON(this.data, `leanread_${id}_${stamp}.json`);
  }

  static recover() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
