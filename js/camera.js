// Webcam + MediaPipe Face Landmarker. Emits one sample per processed video
// frame: { iod, landmarks, t }. Video frames are processed locally in the
// browser and are never stored or sent anywhere.

import { CONFIG } from './config.js';
import { interOcularPx } from './distance.js';

export class FaceTracker {
  constructor(video) {
    this.video = video;
    this.kind = 'camera';
    this.listeners = new Set();
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.loop = this.loop.bind(this);
  }

  onSample(cb) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  async start(onStatus = () => {}) {
    onStatus('Requesting camera permission…');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: CONFIG.camera.width, height: CONFIG.camera.height, facingMode: 'user' },
      audio: false,
    });
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();

    onStatus('Loading face tracking model (first time can take a few seconds)…');
    const vision = await import(CONFIG.mediapipe.bundleUrl);
    const fileset = await vision.FilesetResolver.forVisionTasks(CONFIG.mediapipe.wasmRoot);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: CONFIG.mediapipe.modelUrl, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
    });
    try {
      this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options('GPU'));
    } catch (err) {
      console.warn('GPU delegate unavailable, falling back to CPU', err);
      this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, options('CPU'));
    }

    onStatus('Tracking');
    this.running = true;
    requestAnimationFrame(this.loop);
  }

  loop() {
    if (!this.running) return;
    const v = this.video;
    if (v.readyState >= 2 && v.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = v.currentTime;
      const t = performance.now();
      const result = this.landmarker.detectForVideo(v, t);
      const landmarks = result.faceLandmarks?.[0] ?? null;
      const iod = landmarks ? interOcularPx(landmarks, v.videoWidth, v.videoHeight) : NaN;
      for (const cb of this.listeners) cb({ iod, landmarks, t });
    }
    requestAnimationFrame(this.loop);
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.landmarker?.close();
  }
}
