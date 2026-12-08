// Camera-free distance source for testing and demos. It behaves like the
// FaceTracker (same sample format) but the "viewing distance" comes from a
// slider or the keyboard: ] = lean back (farther), [ = lean in (closer).

const SIM_IOD_AT_UPRIGHT = 100; // fake pixels

export class SimulatedTracker {
  constructor() {
    this.kind = 'simulator';
    this.listeners = new Set();
    this.relative = 1;
    this.noise = 0.015;
    this.running = false;
    this.timer = null;
    this.onKey = this.onKey.bind(this);
  }

  onSample(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async start(onStatus = () => {}) {
    this.running = true;
    window.addEventListener('keydown', this.onKey);
    this.timer = setInterval(() => this.tick(), 1000 / 30);
    onStatus('Simulator: use the slider or the [ and ] keys');
  }

  setRelative(r) {
    this.relative = Math.min(2, Math.max(0.6, r));
  }

  onKey(e) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === ']') {
      this.setRelative(this.relative + 0.05);
      e.preventDefault();
    } else if (e.key === '[') {
      this.setRelative(this.relative - 0.05);
      e.preventDefault();
    }
  }

  // Box–Muller Gaussian noise, so the filter has something realistic to remove.
  gaussian() {
    const u = 1 - Math.random();
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  tick() {
    const t = performance.now();
    const r = this.relative * (1 + this.noise * this.gaussian());
    const iod = SIM_IOD_AT_UPRIGHT / r;
    for (const cb of this.listeners) cb({ iod, landmarks: null, t });
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    window.removeEventListener('keydown', this.onKey);
  }
}
