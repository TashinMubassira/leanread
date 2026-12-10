# LeanRead: Distance-Responsive Typography for Posture-Aware Reading

LeanRead is a browser-based research prototype that uses a laptop’s built-in webcam to estimate how far the reader sits from the screen, and resizes on-screen text so it stays comfortable to read when they lean in or lean back. It implements two adaptation policies, **continuous** and **discrete**, plus a **static** baseline. It also includes a complete within-subjects user-study app and analysis pipeline for comparing them.

*CSE 518 Human-Computer Interaction, course project by Taseen Mubassira.*

**Report:** [report/output/LeanRead_Report.pdf](report/output/LeanRead_Report.pdf) · **Slides:** [report/output/LeanRead_Slides.pdf](report/output/LeanRead_Slides.pdf)

![Live demo: continuous policy while leaning back, with the reading-anchor line shown](docs/images/demo-continuous-leanback.png)

*Live demo (screenshot taken with the built-in simulator): leaning back, the continuous policy has grown the text; the dashed line marks the line being read.*

---

## Features

- **Webcam distance sensing:** MediaPipe Face Landmarker runs in the browser. Viewing distance is estimated from the distance between the outer eye corners, relative to a calibrated upright posture, so no camera intrinsics or extra hardware are needed.
- **Jitter-free signal:** the distance estimate is smoothed with a One Euro filter (Casiez et al., CHI 2012).
- **Three adaptation policies:**
  - *Static*: the text never changes (baseline).
  - *Continuous*: text scale follows distance smoothly, with a 4 % deadband and a rate limit.
  - *Discrete*: three states (near / mid / far) with fixed sizes, plus hysteresis and a 700 ms dwell time.
- **Reading-position anchoring:** when text reflows, the character under an anchor line stays in place, so the reader doesn’t lose their place.
- **Personal calibration:** three captured postures (upright, lean in, lean back) set the zone thresholds and the text sizes.
- **Live demo:** policy switcher, live distance gauge, a sparkline of distance vs. text size, and a camera overlay.
- **User-study mode:** counterbalanced condition order, posture cues, comprehension quiz, Likert items and SUS, final ranking, automatic JSON logging.
- **Simulator:** replaces the webcam with a slider so the whole system can be tested without a camera.
- **Analysis:** an offline simulation that runs the *same* policy code on synthetic posture traces, and a statistics script for study logs.

## Quick start

Requirements: a recent **Chrome, Edge or Brave** (Safari and Firefox also work), a webcam, and an internet connection (the MediaPipe model and fonts load from a CDN on first use).

```bash
git clone https://github.com/TashinMubassira/leanread.git
cd leanread
python3 -m http.server 8000      # or: npm start
```

Open **http://localhost:8000** and allow camera access when asked. The camera only works on `localhost` or `https`, so open the page through the server, not by double-clicking `index.html`.

1. **Live demo** → *Start camera* → *Continue to calibration*.
2. Capture the three postures (2 s each) and choose a comfortable text size.
3. Lean back and forth and watch the text adapt. Switch policies with the buttons or keys **1 / 2 / 3**.

No camera? Click **Use simulator** on the setup screen. A slider (or the **[** and **]** keys) then plays the role of your posture.

## Running the user study

See **[docs/STUDY_PROTOCOL.md](docs/STUDY_PROTOCOL.md)** for the full session script. In short:

1. Open **User study**, enter a participant ID (e.g. `P01`) and number (1, 2, 3, …). The number fixes the counterbalanced condition order.
2. The participant calibrates, does a short practice, then reads one passage with each interface (shown as “Interface 1/2/3”) while following posture cues (sit upright, lean back, lean in, every 20 s).
3. After each passage: 3 comprehension questions, 5 Likert items and the SUS. At the end: a preference ranking.
4. The session file `leanread_<ID>_<timestamp>.json` downloads automatically. Move it into `study-data/`.
5. Analyze:

```bash
pip install -r analysis/requirements.txt
python3 analysis/analyze.py                  # reads study-data/*.json
```

## How it works

![System architecture](docs/images/architecture.png)

**Distance.** For each video frame, the outer eye corners (landmarks 33 and 263) give an apparent eye distance *d* in pixels. Apparent size is inversely proportional to distance, so the relative viewing distance is *r = d_upright / d*: 1.0 when upright, above 1 when leaning back, below 1 when leaning in.

**Smoothing.** *r* passes through a One Euro filter (min cutoff 0.8 Hz, β 0.4). If the face is lost, the last value is held.

**Policies** (`js/policies.js`). The ideal text scale is *r* itself, because that keeps the text’s visual angle constant.

| Policy | Rule | Stability mechanisms |
|---|---|---|
| Static | scale = 1 | none |
| Continuous | scale → clamp(*r*) | 4 % deadband, max 0.5×/s rate, 0.5 px quantization |
| Discrete | scale = level of current zone (near / mid / far) | thresholds at the geometric means between calibrated postures, ±4 % hysteresis, 700 ms dwell |

**Anchoring** (`js/typography.js`). Before a resize, `caretRangeFromPoint` finds the exact character under a line one-third down the reading pane. After the resize, the pane scrolls so that the character is back under the line. The browser’s own scroll anchoring is turned off (`overflow-anchor: none`) so the two don’t fight. A reader who hasn’t scrolled stays at the top.

## Repository structure

```
leanread/
├── index.html              Single-page app: home, camera setup, calibration, demo, study screens
├── css/style.css           All styling
├── js/
│   ├── app.js              Entry point: router, sensing→policy→text pipeline, setup, calibration, demo UI
│   ├── config.js           Every tunable constant (filter, policies, typography, study timing)
│   ├── camera.js           Webcam + MediaPipe Face Landmarker → eye-distance samples
│   ├── simulator.js        Camera-free distance source (slider / keyboard) with the same interface
│   ├── filters.js          One Euro filter, median
│   ├── distance.js         Eye distance → relative distance; calibration model; capture window
│   ├── policies.js         Static, Continuous, Discrete policies (pure, no DOM)
│   ├── typography.js       Applies text size; reading-position anchoring; manual zoom
│   ├── protocol.js         Counterbalanced orders, posture-cue schedule, compensatory-lean detector
│   ├── study.js            Study flow: trials, posture cues, quiz, questionnaire, ranking
│   └── logger.js           Session logging, autosave, JSON download
├── data/
│   ├── passages.js         Practice + 3 test passages (~325 words) with comprehension questions
│   └── questionnaire.js    Likert items, SUS items and SUS scoring
├── tests/
│   ├── core.test.mjs       Unit tests for filters, distance, policies, protocol, SUS (node --test)
│   └── browser/            End-to-end tests driving headless Chrome over DevTools (no dependencies)
├── analysis/
│   ├── simulate.mjs        Technical evaluation: runs js/ policies on synthetic posture traces
│   ├── plot_simulation.py  Figures for the simulation
│   ├── analyze.py          Statistics and figures for study logs (Friedman, Wilcoxon + Holm)
│   ├── requirements.txt    Python dependencies
│   └── output/             Generated results (simulation CSVs, figures; study results go in output/study/)
├── study-data/             Put downloaded session JSON files here (git-ignored)
├── report/
│   ├── build_report.py     Builds the research paper (HTML, DOCX, PDF) from the results files
│   ├── build_slides.py     Builds the 3-slide presentation from the proposal deck
│   ├── assets/             Proposal slide deck used as the template
│   └── output/             Generated report and slides
├── docs/
│   ├── STUDY_PROTOCOL.md   Experimenter script for running a session
│   ├── make_architecture.py  Draws the architecture diagram
│   └── images/             Screenshots and diagrams used in this README, the report and the slides
├── package.json            npm scripts: start, test, simulate
├── LICENSE                 MIT license
└── README.md               This file
```

The core logic (`filters.js`, `distance.js`, `policies.js`, `protocol.js`) does not touch the DOM, so the browser, the unit tests and the offline simulation all run exactly the same code.

## Tests and simulation

```bash
npm test                              # 22 unit tests (Node 18+)
node analysis/simulate.mjs            # 40 synthetic sessions → analysis/output/
python3 analysis/plot_simulation.py   # → analysis/output/figures/

# End-to-end tests in headless Chrome (start the app with `npm start` first)
node tests/browser/study_flow.mjs     # full study session with the simulator
node tests/browser/anchor_drift.mjs   # how far the reader's line moves on resize
```

Reading-position anchoring: with anchoring on, the reader’s character moved at most 10 px on screen when the text resized; with it off, it moved 141–1,360 px, usually off screen (`analysis/output/anchoring_test.md`).

Simulation results (40 runs, seed 518; synthetic data, not participants):

| Policy | Resize episodes/min | Resizes/min while holding a posture | Time legible | Latency to new posture |
|---|---|---|---|---|
| Static | 0 | 0 | 29 % | n/a |
| Continuous | 8.6 | 11.1 | 99.8 % | 1.4 s |
| Discrete | 3.0 | 0.0 | 94.5 % | 2.0 s |

Holding still on a zone boundary, discrete *without* hysteresis flickers about 74 times a minute; with hysteresis and dwell it stays at 0. Full table: `analysis/output/simulation_results.md`.

## Report, slides and video

- **Research report:** [report/output/LeanRead_Report.pdf](report/output/LeanRead_Report.pdf) (also `.docx` and `.html`): the prototype, the rationale behind it, the technical evaluation and the user-study design.
- **Slides (3):** [report/output/LeanRead_Slides.pdf](report/output/LeanRead_Slides.pdf) and `.pptx`, with speaker notes.
- **Demo video:** submitted separately (too large for GitHub).

Both documents are generated from the results files, so their numbers always match the data:

```bash
pip install python-docx python-pptx
python3 report/build_report.py --pdf   # → report/output/LeanRead_Report.{html,docx,pdf}
python3 report/build_slides.py         # → report/output/LeanRead_Slides.pptx
```

The published report and slides use simulator screenshots. The author’s copies with real-webcam photos are built locally with `--photos` from images in `docs/images/private/`, which is not part of this repository.

The report reads its numbers from `analysis/output/`. After a user study, run `analysis/analyze.py` first; the report’s user-study section then fills in automatically.

## Session data format

Each study session downloads one JSON file:

```jsonc
{
  "schema": "leanread-session/1",
  "meta": { "participant": "P01", "participantNumber": 1, "order": ["static", "continuous", "discrete"],
            "source": "camera", "calibration": { "iodRef": 74.2, "near": 0.81, "far": 1.37 },
            "thresholds": {...}, "levels": {...}, "baseSizePx": 18, "config": {...} },
  "trials": [{
    "label": "Interface 1", "condition": "static", "practice": false, "passageId": "lighthouses",
    "words": 322, "readingMs": 104233,
    "events":  [{ "t": 1520, "type": "posture_cue", "cue": "back" },
                { "t": 9800, "type": "font_change", "px": 24.5, "prev": 18, "cause": "policy" },
                { "t": 12000, "type": "manual_zoom", "dir": "in" },
                { "t": 15400, "type": "compensatory_lean", "cue": "back", "r": 1.02 }],
    "samples": [[t_ms, relative_distance, font_px, policy_state, posture_cue], ...],   // 10 Hz
    "quiz": { "answers": [1, 2, 0], "correct": 3, "total": 3 },
    "survey": { "likert": { "readability": 6, ... }, "sus": [4, 2, ...], "susScore": 77.5 }
  }],
  "final": { "ranking": ["discrete", "continuous", "static"], "comments": "..." }
}
```

A **compensatory lean** is logged when, more than 4 s after a posture cue, the participant stays for ≥ 1 s closer than the instructed posture allows (e.g. leans back in during a “lean back” cue), presumably to read.

## Privacy

Video frames are processed in the browser and are never recorded, stored or uploaded. Session logs contain only distance ratios, text sizes, events and questionnaire answers. They are saved only when the experimenter downloads them.

## Limitations

- Relative distance from eye-corner spacing is affected by large head rotations and by glasses that hide the eye corners.
- The MediaPipe model and fonts load from a CDN, so the first run needs internet.
- So far LeanRead has been evaluated with the simulation only. The user study is fully implemented but has not yet been run with participants.
- The simulation uses synthetic posture traces. Its numbers describe the policies’ mechanics, not human perception; the user study is needed for that.

## References

- Casiez, G., Roussel, N., & Vogel, D. (2012). 1€ Filter: A simple speed-based low-pass filter for noisy input in interactive systems. *CHI ’12.*
- Brooke, J. (1996). SUS: A “quick and dirty” usability scale. *Usability Evaluation in Industry.*
- Google. MediaPipe Face Landmarker. https://developers.google.com/mediapipe/solutions/vision/face_landmarker

## License

MIT, see [LICENSE](LICENSE).
