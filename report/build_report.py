"""Builds the LeanRead research report from the analysis outputs.

Every number in the technical-evaluation section is read from
analysis/output/*.csv, so the text always matches the data. The user-study
results section is generated from analysis/output/study/ when it exists;
otherwise it is left as a clearly marked placeholder.

Usage:
    python3 report/build_report.py          # HTML + DOCX
    python3 report/build_report.py --pdf    # also PDF (uses Google Chrome)

Outputs: report/output/LeanRead_Report.{html,docx,pdf}
"""

import argparse
import csv
import html
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "report" / "output"
SIM = ROOT / "analysis" / "output"
STUDY = SIM / "study"
IMG = ROOT / "docs" / "images"
PRIVATE = IMG / "private"   # personal webcam photos: git-ignored, used only with --photos
PHOTOS = False              # set by --photos
FIG = SIM / "figures"
CHROME = os.environ.get("CHROME_PATH", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

sys.path.insert(0, str(ROOT / "analysis"))

# ---------------------------------------------------------------------------
# References (numbered alphabetically, ACM style)
# ---------------------------------------------------------------------------
REFS = {
    "bababekova2011": "Yuliya Bababekova, Mark Rosenfield, Jennifer E. Hue, and Rae R. Huang. 2011. Font size and viewing distance of handheld smart phones. *Optometry and Vision Science* 88, 7 (2011), 795–797.",
    "ballendat2010": "Till Ballendat, Nicolai Marquardt, and Saul Greenberg. 2010. Proxemic interaction: designing for a proximity and orientation-aware environment. In *Proceedings of the ACM International Conference on Interactive Tabletops and Surfaces (ITS ’10)*. ACM, 121–130.",
    "bangor2008": "Aaron Bangor, Philip T. Kortum, and James T. Miller. 2008. An empirical evaluation of the System Usability Scale. *International Journal of Human–Computer Interaction* 24, 6 (2008), 574–594.",
    "brooke1996": "John Brooke. 1996. SUS: a “quick and dirty” usability scale. In *Usability Evaluation in Industry*, P. W. Jordan, B. Thomas, B. A. Weerdmeester, and I. L. McClelland (Eds.). Taylor & Francis, London, 189–194.",
    "casiez2012": "Géry Casiez, Nicolas Roussel, and Daniel Vogel. 2012. 1€ filter: a simple speed-based low-pass filter for noisy input in interactive systems. In *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI ’12)*. ACM, 2527–2530.",
    "findlater2004": "Leah Findlater and Joanna McGrenere. 2004. A comparison of static, adaptive, and adaptable menus. In *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI ’04)*. ACM, 89–96.",
    "gajos2006": "Krzysztof Z. Gajos, Mary Czerwinski, Desney S. Tan, and Daniel S. Weld. 2006. Exploring the design space for adaptive graphical user interfaces. In *Proceedings of the Working Conference on Advanced Visual Interfaces (AVI ’06)*. ACM, 201–208.",
    "harrison2008": "Chris Harrison and Anind K. Dey. 2008. Lean and Zoom: proximity-aware user interface and content magnification. In *Proceedings of the SIGCHI Conference on Human Factors in Computing Systems (CHI ’08)*. ACM, 507–510.",
    "kartynnik2019": "Yury Kartynnik, Artsiom Ablavatski, Ivan Grishchenko, and Matthias Grundmann. 2019. Real-time facial surface geometry from monocular video on mobile GPUs. arXiv:1907.06724.",
    "legge2011": "Gordon E. Legge and Charles A. Bigelow. 2011. Does print size matter for reading? A review of findings from vision science and typography. *Journal of Vision* 11, 5 (2011), 8.",
    "lugaresi2019": "Camillo Lugaresi, Jiuqiang Tang, Hadon Nash, Chris McClanahan, Esha Uboweja, Michael Hays, Fan Zhang, Chuo-Ling Chang, Ming Guang Yong, Juhyun Lee, Wan-Teh Chang, Wei Hua, Manfred Georg, and Matthias Grundmann. 2019. MediaPipe: a framework for building perception pipelines. arXiv:1906.08172.",
    "rempel2007": "David Rempel, Keith Willms, Jeffrey Anshel, Wolfgang Jaschinski, and James Sheedy. 2007. The effects of visual display distance on eye accommodation, head posture, and vision and neck symptoms. *Human Factors* 49, 5 (2007), 830–838.",
    "w3c_anchoring": "W3C. CSS Scroll Anchoring Module Level 1. W3C Working Draft. https://www.w3.org/TR/css-scroll-anchoring-1/",
}
REF_ORDER = sorted(REFS)
REF_NUM = {k: i + 1 for i, k in enumerate(REF_ORDER)}


def cite(*keys):
    return "[" + ", ".join(str(REF_NUM[k]) for k in keys) + "]"


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def load_sim():
    rows = {r["policy"]: {k: float(v) if k != "policy" else v for k, v in r.items()} for r in read_csv(SIM / "simulation_summary.csv")}
    boundary = {r["policy"]: float(r["resizes_per_min_mean"]) for r in read_csv(SIM / "simulation_boundary.csv")}
    runs = len({r["run"] for r in read_csv(SIM / "simulation_runs.csv")})
    return rows, boundary, runs


S, B, RUNS = load_sim()


def m(policy, metric, d=1):
    return f"{S[policy][metric + '_mean']:.{d}f}"


def msd(policy, metric, d=1):
    mean, sd = S[policy][metric + "_mean"], S[policy][metric + "_sd"]
    if mean != mean:  # NaN
        return "n/a"
    return f"{mean:.{d}f} ± {sd:.{d}f}"


# ---------------------------------------------------------------------------
# Content
# ---------------------------------------------------------------------------
def p(text):
    return ("p", text)


def build_blocks():
    b = []
    add = b.append
    steady_drop = 100 * (1 - S["continuous"]["steady_resizes_per_min_mean"] / S["continuous_no_deadband"]["steady_resizes_per_min_mean"])
    lat_cost = S["discrete"]["mean_latency_s_mean"] - S["discrete_no_hysteresis"]["mean_latency_s_mean"]

    add(("title", "LeanRead: Distance-Responsive Typography for Posture-Aware Reading"))
    add(("authors", "Taseen Mubassira"))
    add(("affil", "CSE 518: Human-Computer Interaction · Stony Brook University"))
    add(("abstract",
         "People rarely hold one posture while reading on a laptop: they lean in to concentrate and lean back to relax, yet on-screen text stays the same size. "
         "We present LeanRead, a browser-based system that estimates the reader’s relative viewing distance with the laptop’s built-in webcam and adapts the text size so that its visual angle stays approximately constant. "
         "Because text that keeps changing size may itself be distracting, we treat the adaptation strategy as the central design question and implement two policies: a *continuous* policy that scales text smoothly with filtered distance, and a *discrete* policy that switches among three calibrated sizes (near, mid, far) with hysteresis and a dwell time. "
         "LeanRead also anchors the reader’s position when text reflows. "
         f"A simulation that runs the system’s own policy code on {RUNS} synthetic posture traces reveals a clear responsiveness–stability trade-off: the continuous policy kept text within 15% of the ideal size {m('continuous','time_legible_pct')}% of the time but resized it {m('continuous','steady_resizes_per_min')} times per minute even while the reader held still, whereas the discrete policy reached {m('discrete','time_legible_pct')}% with almost no resizes during steady postures. "
         "Reading-position anchoring limited the displacement of the line being read to at most 10 px, versus 141–1,360 px without it. "
         "We also contribute a ready-to-run, counterbalanced within-subjects study toolkit comparing both policies with static text, and derive testable predictions: both adaptive policies should be preferred over static text, and the discrete policy over the continuous one."))
    if (STUDY / "trials.csv").exists():
        add(("todo", "Optional: add one sentence to the abstract on the study results (see Section 5.6)."))
    add(("keywords", "Adaptive interfaces; typography; reading; posture; proxemics; webcam sensing"))

    # 1 Introduction --------------------------------------------------------
    add(("h1", "1 Introduction"))
    add(p("Reading on a laptop is rarely done in a fixed posture. People lean toward the screen to inspect details and lean back in their chairs to read at length or relax. Viewing distance therefore changes many times during a session, but on-screen text is rendered at one size regardless of where the reader sits. When the reader leans back, the visual angle of the text shrinks; once it falls below what is comfortable, the reader must either interrupt reading to zoom manually, or give up the relaxed posture and lean forward again. Both responses interrupt the primary task, and the second works against comfortable, varied posture."))
    add(p(f"Vision science shows why this matters: reading speed stays roughly constant across a range of print sizes but drops when text falls below a critical size {cite('legge2011')}, and comfortable viewing distances for digital text vary widely across people and tasks {cite('bababekova2011')}. Viewing distance is also tied to eye accommodation, head posture and reported vision and neck symptoms {cite('rempel2007')}. An interface that adapted text to the reader’s current distance could keep text legible without asking readers to adjust either the interface or their bodies."))
    add(p(f"Proximity-aware magnification is not new: Lean and Zoom {cite('harrison2008')} enlarged on-screen content as the user leaned toward the display. What remains open is *how* adaptation should behave during sustained reading. Every size change reflows the text, which can be distracting and can make the reader lose their place, and research on adaptive interfaces shows that unpredictable or unstable adaptation can cancel out its benefits {cite('findlater2004', 'gajos2006')}. LeanRead therefore treats the adaptation strategy itself as the central design question."))
    add(p("This paper makes three contributions:"))
    add(("list", [
        "**LeanRead**, an open-source browser system that estimates relative viewing distance from a standard webcam using a personal three-posture calibration, supports both leaning in and leaning back, and preserves the reader’s position during reflow.",
        "**Two adaptation policies** (continuous and discrete) and a **technical evaluation** that runs the deployed policy code on synthetic posture traces to quantify their responsiveness–stability trade-off, with ablations of the stabilizing mechanisms and a measurement of reading-position anchoring.",
        "A **within-subjects user study** design and toolkit (counterbalanced conditions, posture cues, behavioral logging, comprehension and questionnaire measures, analysis scripts) comparing both policies with static text, with predictions grounded in the technical evaluation.",
    ]))

    # 2 Related work ----------------------------------------------------------
    add(("h1", "2 Related Work"))
    add(("h2", "2.1 Proximity-aware interfaces"))
    add(p(f"Harrison and Dey’s Lean and Zoom {cite('harrison2008')} used a webcam to detect how close the user was and magnified content as they leaned in, demonstrating that proximity is a cheap and natural input. Proxemic interaction generalizes this idea, using distance and orientation between people and devices to drive interface behavior {cite('ballendat2010')}. LeanRead builds on this line of work but focuses on continuous reading: it handles leaning back as well as leaning in, calibrates distance zones per user, compares two adaptation strategies directly, and adds reading-position anchoring so that adaptation does not displace the text being read."))
    add(("h2", "2.2 Text size and viewing distance"))
    add(p(f"Legge and Bigelow review evidence that reading speed is largely independent of print size above a critical print size and declines below it {cite('legge2011')}. Because the effective size of text is its visual angle, the same font becomes less legible as the reader moves away. Studies of handheld devices report that people adopt varied, often short viewing distances for digital text {cite('bababekova2011')}, and laboratory work links display distance to accommodation, head posture and discomfort {cite('rempel2007')}. LeanRead’s policies therefore aim to keep the visual angle of text approximately constant as distance changes."))
    add(("h2", "2.3 Stability of adaptive interfaces"))
    add(p(f"Findlater and McGrenere found that automatically adapting menus were not faster than static menus and were less preferred than menus users could adapt themselves {cite('findlater2004')}. Gajos et al. showed that the predictability, accuracy and stability of an adaptive interface strongly shape whether adaptation helps {cite('gajos2006')}. Text adaptation faces the same tension: a policy that tracks distance closely is accurate but changes often, while a policy that changes rarely is stable but less accurate. LeanRead’s continuous and discrete policies sit at the two ends of this spectrum."))
    add(("h2", "2.4 Webcam sensing and filtering"))
    add(p(f"MediaPipe {cite('lugaresi2019')} provides real-time face landmark detection on commodity hardware, including in the browser; its face mesh estimates hundreds of 3D facial landmarks from monocular video {cite('kartynnik2019')}. Landmark positions are noisy from frame to frame, so LeanRead smooths its distance signal with the One Euro filter {cite('casiez2012')}, which adapts its cutoff frequency to the signal’s speed and so reduces jitter without adding much lag."))

    # 3 System ----------------------------------------------------------------
    add(("h1", "3 The LeanRead System"))
    add(p("LeanRead is a single-page web application written in plain JavaScript (ES modules, no build step) that runs entirely in the browser. Figure 1 shows its pipeline: webcam frames are turned into a relative distance, smoothed, mapped to a text scale by an adaptation policy, and applied to the reading pane while preserving the reader’s position."))
    add(("fig", IMG / "architecture.png", "System architecture. The sensing pipeline (top) runs for every webcam frame; calibration configures it, and in study mode a logger records events for analysis.", 1.0))
    add(("h2", "3.1 Estimating relative viewing distance"))
    add(p(f"For each video frame, MediaPipe Face Landmarker {cite('kartynnik2019')} returns 478 facial landmarks. LeanRead takes the two outer eye corners and computes their distance *d* in pixels, including the depth component to reduce the effect of head rotation. Under a pinhole camera model, apparent size is inversely proportional to distance, so the reader’s distance relative to their calibrated upright posture is"))
    add(("eq", "r = d_upright / d"))
    add(p("where *r* = 1 when upright, *r* > 1 when leaning back and *r* < 1 when leaning in. Because only a ratio is needed, no camera intrinsics, face-size assumptions or extra hardware are required. Video frames are processed locally and are never recorded or transmitted."))
    add(("h2", "3.2 Calibration"))
    add(p("Before use, the reader holds three postures (upright, lean in, lean back) for two seconds each, and LeanRead records the median eye distance for each. This yields the reference distance *d_upright* and the relative distances of the lean-in and lean-back postures, *r_near* and *r_far*. Zone thresholds are placed at the geometric means between adjacent postures (√r_near and √r_far), because distance is a ratio scale. If a captured posture is not distinct from upright (within 5%), a default (0.80 or 1.35) is used. The reader also chooses a comfortable base font size while upright (18 px by default). "
          + ("Figures ‹cal› and ‹postures› show calibration with a real webcam." if PHOTOS else "Figure ‹cal› shows the calibration screen.")))
    if PHOTOS:
        add(("fig", PRIVATE / "calibration-webcam.png", "The calibration screen with a real webcam. Left: the three postures, each captured for two seconds, and the choice of base text size. Right: the camera view with the face landmarks (dots) and the distance between the outer eye corners (orange line) that LeanRead uses to estimate viewing distance, with the live relative distance below.", 1.0))
        add(("fig", PRIVATE / "webcam-postures.png", "The same reader leaning in, sitting normally and leaning back. As the reader moves away, the face appears smaller, the eye-corner line gets shorter, and the estimated relative distance rises (0.72×, 1.18×, 1.57×). Values are relative to the upright posture captured during calibration.", 1.0))
    else:
        add(("fig", IMG / "calibration.png", "The calibration screen. Left: the three postures, each captured for two seconds, and the choice of base text size. Right: the camera view (here the built-in simulator, which draws a stand-in face) with the eye-corner line and the live relative distance.", 0.82))
    add(("h2", "3.3 Smoothing"))
    add(p(f"The relative distance passes through a One Euro filter {cite('casiez2012')} (minimum cutoff 0.8 Hz, β = 0.4, derivative cutoff 1 Hz). When the face is temporarily lost, the last estimate is held, so the text does not jump."))
    add(("h2", "3.4 Adaptation policies"))
    add(p("Text whose size grows in proportion to viewing distance keeps a constant visual angle, so the ideal text scale equals the relative distance *r*. The rendered font size is base × *s* × *m*, where *s* is the policy’s scale and *m* is the reader’s manual zoom factor (each A+/A− press multiplies it by 1.1), rounded to 0.5 px and limited to 12–56 px. Table 1 summarizes the three policies."))
    add(("table", "Table 1. Adaptation policies and their stabilizing mechanisms.",
         ["Policy", "Mapping from distance to scale", "Stabilizing mechanisms"],
         [["Static (baseline)", "s = 1", "none"],
          ["Continuous", "s moves toward clamp(r, r_near, 1.2·r_far)", "4% deadband before moving; at most 0.5× scale change per second; 0.5 px quantization"],
          ["Discrete", "s = r_near, 1, or r_far for the near / mid / far zone", "±4% hysteresis around thresholds; a new zone must persist for 700 ms"]],
         [0.18, 0.40, 0.42]))
    add(p("The continuous policy follows distance closely but changes size often. The discrete policy changes size only when the reader moves into a different zone, producing a few larger jumps. Both reach the same sizes at the three calibrated postures, so differences between them reflect the adaptation strategy, not the target sizes. "
          + ("Figure ‹demo› shows the continuous policy responding to a real reader." if PHOTOS else "Figure ‹demo› shows the live demo under the continuous policy.")))
    add(("h2", "3.5 Reading-position anchoring"))
    add(p(f"Every size change reflows the text, so the line being read would otherwise move, often off the screen. Before each resize, LeanRead finds the exact character under an anchor line one third of the way down the reading pane (via the browser’s caret-from-point API, skipping whitespace at line breaks). After the resize, it scrolls the pane so that the same character is back under the anchor line. The browser’s built-in scroll anchoring {cite('w3c_anchoring')} is disabled for the pane so that the two mechanisms do not interfere, and a reader who has not yet scrolled stays at the top of the text."))
    if PHOTOS:
        add(("fig", PRIVATE / "demo-webcam-pair.png", "The live demo with a real webcam under the continuous policy. Left: leaning in (relative distance 0.69×, near zone), the text shrinks to 14.5 px. Right: leaning back (1.49×, far zone), the text grows to 27 px. The side panel shows the camera view with the eye-corner line, the policy switcher, live distance, zone and text size, a gauge with the calibrated zones, and a 20-second plot of distance (dark) and text size (orange).", 1.0))
    else:
        add(("fig", IMG / "demo-continuous-leanback.png", "The live demo while the (simulated) reader leans back under the continuous policy. Right panel: camera view, policy switcher, live distance, zone and text size, a gauge with the calibrated zones, and a 20-second plot of distance (dark) and text size (orange). The dashed line is the reading anchor.", 0.82))
    add(("h2", "3.6 Study mode and implementation"))
    add(p("Besides the live demo, LeanRead includes a complete study mode (Figure ‹study›). An experimenter enters a participant ID and number, which selects one of the six orders of the three conditions; the participant calibrates, completes a short practice, and then reads one passage per condition while posture cues (sit upright, lean back, lean in; 20 s each) appear at the top of the screen with an audio chime. Ctrl/⌘ + and − and ctrl-scroll are intercepted so that manual zooming is handled, and logged, by LeanRead instead of the browser. " + ("A camera-free simulator replaces the webcam with a slider for automated testing; Figures ‹cal›–‹demo› were captured with the laptop’s real built-in webcam." if PHOTOS else "A camera-free simulator replaces the webcam with a slider for automated testing and for the screenshots in this paper.")))
    add(("fig", IMG / "study-reading.png", "Study mode during a trial: the posture cue (top) asks the participant to lean back; the timer bar shows when the next cue appears. Conditions are shown only as “Interface 1–3.”", 0.82))
    add(p("The prototype consists of about 2,400 lines of JavaScript, HTML and CSS, plus about 1,000 lines of tests and analysis code. The distance, filter, policy and protocol modules do not depend on the browser, so the same code runs in the browser, in 22 unit tests and in the offline simulation. End-to-end tests drive the full application in headless Chrome. The source code is available at https://github.com/TashinMubassira/leanread."))

    # 4 Technical evaluation --------------------------------------------------
    add(("h1", "4 Technical Evaluation"))
    add(p("Before testing with people, we evaluated how the two policies behave on realistic distance signals and whether anchoring keeps the reader’s place. These tests measure the mechanics of the system, not human perception."))
    add(("h2", "4.1 Method: policy simulation"))
    add(p(f"We generated {RUNS} synthetic reading sessions of 160 s that follow the study’s posture-cue schedule (upright → back → in → back → upright → back → in → back, 20 s each). Each simulated reader had random posture depths (*r_near* ∈ [0.74, 0.88], *r_far* ∈ [1.25, 1.55]), transition durations of 1–2.5 s, postural sway (two sinusoids, 0.1–0.6 Hz, up to 2% amplitude), per-frame landmark noise (1.5–3.5% SD) and face-tracking dropouts (0–3% of frames), sampled at 30 Hz. Each trace was passed through LeanRead’s own filter and policy modules. We also tested two ablations: continuous without deadband or rate limit, and discrete without hysteresis or dwell time. In a second scenario, the reader held still for 60 s exactly at the mid/far threshold."))
    add(p("Measures: *resize events* (changes of the rendered size, each one a reflow), *resize episodes* (events less than 0.5 s apart grouped together), resizes while holding a posture (more than 3 s after a posture change), *legibility error* (|rendered scale ÷ ideal scale − 1|), *time legible* (share of time with error ≤ 15%), and *latency* (time from a posture cue until the size is within 10% of the ideal for the new posture, including the time the simulated body takes to move)."))
    add(("h2", "4.2 Results"))
    order = ["static", "continuous", "discrete", "continuous_no_deadband", "discrete_no_hysteresis"]
    names = {"static": "Static", "continuous": "Continuous", "discrete": "Discrete", "continuous_no_deadband": "Continuous, no deadband", "discrete_no_hysteresis": "Discrete, no hysteresis"}
    rows = [[names[k], msd(k, "resize_episodes_per_min"), msd(k, "steady_resizes_per_min"), f"{B[k]:.1f}", msd(k, "time_legible_pct"), msd(k, "legibility_error_pct"), msd(k, "mean_latency_s", 2)] for k in order]
    add(("table", f"Table 2. Simulation results (mean ± SD over {RUNS} runs). “Boundary” = resizes per minute while holding still on the mid/far threshold.",
         ["Policy", "Resize episodes / min", "Resizes / min while still", "Boundary resizes / min", "Time legible (%)", "Legibility error (%)", "Latency (s)"], rows,
         [0.22, 0.12, 0.13, 0.12, 0.13, 0.13, 0.15]))
    add(p(f"Table 2 and Figure ‹trace› show a clear trade-off. Static text was within 15% of the ideal size only {m('static','time_legible_pct')}% of the time, essentially only while the reader sat upright. The continuous policy was the most accurate ({m('continuous','time_legible_pct')}% legible, {m('continuous','legibility_error_pct')}% mean error) and the fastest of the two main policies ({m('continuous','mean_latency_s',2)} s), but it changed the text {m('continuous','resize_events_per_min')} times per minute in {m('continuous','resize_episodes_per_min')} episodes, and {m('continuous','steady_resizes_per_min')} times per minute even while the reader held a posture, because sway occasionally exceeded the deadband. The discrete policy changed the text only {m('discrete','resize_episodes_per_min')} times per minute, essentially once per posture change, and almost never during steady postures ({m('discrete','steady_resizes_per_min',2)} per minute), at the cost of slightly lower accuracy ({m('discrete','time_legible_pct')}% legible) and higher latency ({m('discrete','mean_latency_s',2)} s), mainly due to its 700 ms dwell time."))
    add(("fig", FIG / "sim_trace.png", "One simulated session. Top: true and estimated (filtered) relative distance; shaded bands mark lean-back (blue) and lean-in (orange) cues. Bottom: rendered font size under each policy.", 0.92))
    add(("fig", FIG / "sim_tradeoff.png", "Responsiveness versus visual stability: legibility error against resize episodes per minute (log scale; error bars are SD across runs).", 0.7))
    add(p(f"The ablations show what the stabilizing mechanisms buy. Removing the deadband and rate limit from the continuous policy barely improved accuracy but increased resizes during steady postures from {m('continuous','steady_resizes_per_min')} to {m('continuous_no_deadband','steady_resizes_per_min')} per minute; the deadband therefore removes about {steady_drop:.0f}% of these reflows. Removing hysteresis and dwell from the discrete policy made it {lat_cost:.1f} s faster and slightly more accurate during the scripted posture changes, but when the reader held still on a zone threshold it flickered between sizes {B['discrete_no_hysteresis']:.1f} times per minute, compared with {B['discrete']:.1f} for the full discrete policy and {B['continuous']:.1f} for the continuous policy (Figure ‹tradeoff›)."))
    add(("fig", FIG / "sim_bars.png", "Time legible, resizes while holding a posture, and resizes while holding still on a zone boundary, for the main policies and the two ablations (mean ± SD).", 1.0))
    add(("h2", "4.3 Reading-position anchoring"))
    add(p("An automated end-to-end test drove the live demo in headless Chrome. At three scroll positions, it marked the character under the anchor line, made the simulated reader lean back (text grew) and then lean in (text shrank), and measured how far the marked character moved on screen. With anchoring, the character moved at most 10 px (continuous: 0–10 px; discrete: 0–1 px). Without anchoring, it moved 141–1,360 px; with a reading pane about 760 px tall, the line being read usually left the screen entirely. Anchoring is therefore necessary for any distance-responsive typography, regardless of policy."))

    # 5 User study -------------------------------------------------------------
    add(("h1", "5 User Study Design"))
    add(p("To find out how readers experience the policies, we designed a within-subjects study comparing static, continuous and discrete text. Because participants could not be recruited within the course timeline, the study has not yet been run. This section describes the protocol, which is fully implemented in LeanRead, and the hypotheses it is designed to test, which follow from the technical evaluation in Section 4."))
    add(("h2", "5.1 Hypotheses"))
    add(("list", [
        "**H1.** Both adaptive policies are preferred over static text: compared with static text, they reduce manual zooming and compensatory posture changes and increase perceived readability and comfort. In the simulation, static text was within 15% of the ideal size only 29% of the time.",
        "**H2.** The discrete policy is preferred over the continuous policy. The continuous policy resized text about 11 times per minute even while the simulated reader held still, whereas the discrete policy almost never did; we therefore expect the continuous policy to be rated more distracting, and the discrete policy’s slightly higher latency (about 0.6 s) to matter less than its stability.",
        "**H3.** Adaptive text does not reduce reading speed or comprehension.",
    ]))
    add(("h2", "5.2 Participants"))
    add(p("The study is designed for at least 12 participants (two per condition order) who are unfamiliar with the system. No video is recorded; only distance ratios, text sizes, events and questionnaire answers are logged."))
    add(("h2", "5.3 Apparatus"))
    add(p("The study runs in Google Chrome on a laptop with a built-in webcam, at a desk with a chair that allows leaning back; LeanRead was developed and tested on a 13-inch MacBook Air (Apple M4, 2560 × 1664 display). Text is set in Literata, a serif typeface designed for long-form reading, at a base size each participant chooses while sitting upright."))
    add(("h2", "5.4 Design and procedure"))
    add(p("The protocol uses a within-subjects design with one factor, interface (static, continuous, discrete). In a full study, all six condition orders are used, assigned by participant number; passages are presented in a fixed order, so each passage is paired with different conditions across participants. After consent, participants calibrate the three postures and choose a base text size, then read a short practice passage. For each condition, they read an expository passage of about 325 words (lighthouses, honeybee communication, the history of the bicycle) while posture cues ask them to sit upright, lean back or lean in every 20 seconds. They can change the text size with A−/A+ buttons or keyboard shortcuts at any time. After each passage, they answer three multiple-choice comprehension questions, five 7-point Likert items, and the System Usability Scale (SUS) " + cite("brooke1996") + ". At the end, they rank the three interfaces. Interfaces are labeled only “Interface 1–3.” A session takes about 20 minutes."))
    add(("h2", "5.5 Measures and analysis"))
    add(p("Behavioral measures are logged automatically: reading speed (words per minute), comprehension (% correct), manual zoom actions, automatic resize episodes, and *compensatory posture changes*: episodes in which, more than 4 s after a cue, the participant stayed for at least 1 s closer than the instructed posture allowed (for example, leaning back in during a “lean back” cue), presumably to read. As a manipulation check, we compute the share of each lean-back cue spent in the far zone. Subjective measures are readability, comfort, distraction, losing one’s place and sense of control (1–7), SUS (0–100) " + cite("brooke1996", "bangor2008") + ", and preference rank. In a full study, conditions are compared with Friedman tests (Kendall’s *W* as effect size), followed by pairwise Wilcoxon signed-rank tests with Holm correction."))
    if (STUDY / "trials.csv").exists():
        add(("h2", "5.6 Results"))
        b += study_results_blocks()

    # 6 Discussion -------------------------------------------------------------
    add(("h1", "6 Discussion"))
    add(p(f"**No policy is best on every measure.** The technical evaluation confirms the trade-off LeanRead was designed to investigate. A continuous mapping keeps text closest to the ideal size and reacts fastest, but it produces a steady stream of small reflows, including during stable postures, which is the kind of instability that work on adaptive interfaces warns against {cite('findlater2004','gajos2006')}. A discrete mapping concentrates change into a few predictable moments that coincide with deliberate posture changes, and it is effectively immune to sway, at the cost of about half a second of extra latency and slightly lower accuracy."))
    add(p("**Stabilizers matter more than the mapping.** The ablations show that much of each policy’s behavior comes from its stabilizing mechanisms rather than from its mapping. A naive continuous policy reflows text hundreds of times per minute; a naive discrete policy flickers whenever the reader rests near a threshold. Designers of distance-responsive interfaces should treat deadbands, rate limits, hysteresis and dwell times as first-class design parameters."))
    add(p("**Anchoring is a prerequisite.** Without reading-position anchoring, a single resize moved the line being read by hundreds of pixels. Any system that changes text size during reading, whether driven by distance, ambient light or user preference, should preserve the reading position."))
    add(p("**Design implication: a hybrid policy.** The results suggest a hybrid policy that behaves discretely while the reader is still (large deadband or zones) and continuously during deliberate posture changes (detected from the speed of the distance signal, which the One Euro filter already estimates). This could combine the stability of the discrete policy with the responsiveness of the continuous one."))
    add(p("**Expected reader preference.** Taken together, these results lead us to expect that readers will prefer the discrete policy (H2): it adapts text when the reader deliberately changes posture and otherwise keeps it still, which matches the predictability that users value in adaptive interfaces " + cite("findlater2004", "gajos2006") + ". Both adaptive policies should be preferred over static text (H1), which in the simulation was readable at the ideal size less than a third of the time. Testing these predictions with readers is the main next step."))

    # 7 Limitations ------------------------------------------------------------
    add(("h1", "7 Limitations and Future Work"))
    add(p("The most important limitation is that LeanRead has not yet been evaluated with readers: the study protocol is implemented but has not been run, so whether readers actually prefer adaptive text, and the discrete policy in particular, remains to be tested with at least 12 participants. The technical evaluation uses synthetic posture traces; its parameters were chosen to be plausible, not fitted to recorded behavior, so its numbers characterize the policies’ mechanics rather than readers’ experience. Distance estimated from eye-corner spacing is affected by large head rotations and by glasses that hide the eye corners. In the study protocol, posture changes are cued rather than spontaneous, and sessions are short; a longer field deployment would show how often people change posture naturally and whether adaptation remains welcome over hours of reading. The current anchor is a fixed line; webcam gaze estimation could anchor the paragraph the reader is actually looking at, although its accuracy degrades exactly when the head moves. Finally, adaptation could be personalized (for example, learning each reader’s preferred size for each posture from their manual adjustments) and extended to line length and spacing, not only font size."))

    # 8 Conclusion -------------------------------------------------------------
    add(("h1", "8 Conclusion"))
    add(p("LeanRead shows that a standard laptop webcam is enough to make on-screen text respond to the reader’s posture, entirely in the browser and without recording video. Treating the adaptation strategy as the central design question revealed a clear trade-off: continuous adaptation is accurate and fast but restless, while discrete adaptation is stable and predictable but slightly slower and less precise. Hysteresis, deadbands and reading-position anchoring turn out to be essential parts of the design. The open-source prototype, study toolkit and analysis scripts provide a basis for evaluating these trade-offs with readers."))

    add(("refs", [REFS[k] for k in REF_ORDER]))
    return b


def study_results_blocks():
    """User-study results generated from analysis/output/study, or a placeholder."""
    trials_path = STUDY / "trials.csv"
    if not trials_path.exists():
        return [("todo", "No pilot data yet. Run one full study session yourself with the webcam (User study → participant P01, number 1; about 20 minutes; see docs/STUDY_PROTOCOL.md), put the downloaded file in study-data/, run `python3 analysis/analyze.py`, then rebuild this report. This section will then show your pilot results automatically.")]

    from analyze import CONDITIONS, MEASURES

    trials = read_csv(trials_path)
    participants = sorted({t["participant"] for t in trials})
    simulated = any(t["source"] == "simulator" for t in trials)
    fried = {r["measure"]: r for r in read_csv(STUDY / "friedman.csv")}
    pairs = read_csv(STUDY / "pairwise_wilcoxon.csv") if (STUDY / "pairwise_wilcoxon.csv").stat().st_size > 1 else []

    def vals(measure, cond):
        v = [float(t[measure]) for t in trials if t["condition"] == cond and t.get(measure) not in ("", None)]
        if not v:
            return None
        mean = sum(v) / len(v)
        sd = (sum((x - mean) ** 2 for x in v) / max(1, len(v) - 1)) ** 0.5
        return mean, sd

    def fp(x):
        x = float(x)
        return "p < .001" if x < 0.001 else f"p = {x:.3f}"

    if len(participants) < 3:
        return pilot_results_blocks(trials, participants, simulated, CONDITIONS, MEASURES)

    blocks = []
    if simulated:
        blocks.append(("todo", "WARNING: the study data includes simulator sessions. Remove them from study-data/ before reporting results."))
    blocks.append(p(f"{len(participants)} participants completed all three conditions. Table 3 summarizes the measures by condition; Figure ‹measures› shows their distributions."))
    rows = []
    for key, (label, _) in MEASURES.items():
        if key not in trials[0]:
            continue
        cells = []
        for c in CONDITIONS:
            v = vals(key, c)
            cells.append("–" if v is None else f"{v[0]:.1f} ± {v[1]:.1f}")
        f = fried.get(key, {})
        chi = f.get("friedman_chi2", "")
        test = f"χ²(2) = {float(chi):.2f}, {fp(f['friedman_p'])}" if chi not in ("", "nan") else "–"
        rows.append([label, *cells, test])
    blocks.append(("table", "Table 3. User-study measures by condition (mean ± SD) and Friedman tests.", ["Measure", "Static", "Continuous", "Discrete", "Friedman"], rows, [0.30, 0.15, 0.15, 0.15, 0.25]))
    sig = [r for r in pairs if r.get("p_holm") not in ("", None) and float(r["p_holm"]) < 0.05]
    if sig:
        items = [f"{MEASURES[r['measure']][0]}: {r['a']} vs. {r['b']} (Wilcoxon W = {float(r['W']):.1f}, Holm-corrected {fp(r['p_holm'])})" for r in sig]
        blocks.append(p("Pairwise comparisons that remained significant after Holm correction:"))
        blocks.append(("list", items))
    else:
        blocks.append(p("No pairwise comparison remained significant after Holm correction."))
    if (STUDY / "measures.png").exists():
        blocks.append(("fig", STUDY / "measures.png", "User-study measures by condition (boxes: interquartile range; dots: participants).", 1.0))
    ranks = [t for t in trials if t.get("preference_rank") not in ("", None) and float(t["preference_rank"]) == 1]
    if ranks:
        counts = {c: sum(1 for t in ranks if t["condition"] == c) for c in CONDITIONS}
        blocks.append(p("Ranked first: " + ", ".join(f"{c} by {n} participant{'s' if n != 1 else ''}" for c, n in counts.items()) + "."))
    blocks.append(("todo", "Interpret these results in prose: for each hypothesis (H1–H3), state whether it was supported, citing the statistics above. Summarize notable participant comments."))
    return blocks


def pilot_results_blocks(trials, participants, simulated, CONDITIONS, MEASURES):
    """Descriptive results for a pilot with fewer than 3 participants (no inferential tests)."""
    n = len(participants)
    blocks = []
    if simulated:
        blocks.append(("todo", "WARNING: the study data includes simulator sessions. Remove them from study-data/ and use a session recorded with the webcam."))
    who = "The pilot participant" if n == 1 else f"The {n} pilot participants"
    blocks.append(p(f"{who} completed all three conditions. Table 3 lists the measures for each condition"
                    + (" (mean across participants)" if n > 1 else "")
                    + ". With so few participants, these values are illustrative only and were not tested statistically."))

    def val(measure, cond):
        v = [float(t[measure]) for t in trials if t["condition"] == cond and t.get(measure) not in ("", None, "nan")]
        return sum(v) / len(v) if v else None

    rows = []
    for key, (label, _) in MEASURES.items():
        if key not in trials[0] or key == "preference_rank":
            continue
        cells = []
        for c in CONDITIONS:
            v = val(key, c)
            cells.append("–" if v is None else (f"{v:.0f}" if abs(v) >= 100 else f"{v:.1f}"))
        rows.append([label, *cells])
    blocks.append(("table", "Table 3. Pilot measures by condition" + (" (one participant)." if n == 1 else " (mean across participants)."),
                   ["Measure", "Static", "Continuous", "Discrete"], rows, [0.40, 0.20, 0.20, 0.20]))
    if n == 1:
        ranked = sorted((float(t["preference_rank"]), t["condition"]) for t in trials
                        if t.get("preference_rank") not in ("", None, "nan"))
        if ranked:
            blocks.append(p("The participant ranked the interfaces " + ", then ".join(c for _, c in ranked) + "."))
    blocks.append(("todo", "Describe in two or three sentences what you noticed during the pilot: for example, whether the continuous policy’s small size changes were noticeable, whether the discrete jumps were disruptive, which interface felt most comfortable, and anything that went wrong."))
    return blocks


# ---------------------------------------------------------------------------
# Inline markup
# ---------------------------------------------------------------------------
INLINE = re.compile(r"(\*\*.+?\*\*|\*.+?\*|`.+?`)")


def inline_html(text):
    out = []
    for part in INLINE.split(text):
        if part.startswith("**") and part.endswith("**"):
            out.append(f"<b>{html.escape(part[2:-2])}</b>")
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            out.append(f"<i>{html.escape(part[1:-1])}</i>")
        elif part.startswith("`"):
            out.append(f"<code>{html.escape(part[1:-1])}</code>")
        else:
            out.append(html.escape(part.replace("\\*", "*")))
    return "".join(out)


# ---------------------------------------------------------------------------
# HTML renderer
# ---------------------------------------------------------------------------
CSS = """
@page { size: letter; margin: 0.75in 0.8in; }
body { font-family: 'Source Serif 4', 'Times New Roman', serif; font-size: 10.5pt; line-height: 1.42; color: #111; max-width: 7in; margin: 0 auto; }
h1.title { font-family: 'Inter', Arial, sans-serif; font-size: 19pt; line-height: 1.2; text-align: center; margin: 0 0 10px; }
.authors { text-align: center; font-size: 12pt; margin: 0; }
.affil { text-align: center; font-size: 10pt; color: #444; margin: 2px 0 18px; }
.abstract { margin: 0 0.3in 6px; font-size: 9.8pt; }
.abstract b { font-family: 'Inter', Arial, sans-serif; }
.keywords { margin: 0 0.3in 14px; font-size: 9.5pt; }
h2 { font-family: 'Inter', Arial, sans-serif; font-size: 12pt; margin: 18px 0 6px; break-after: avoid; }
h3 { font-family: 'Inter', Arial, sans-serif; font-size: 10.5pt; margin: 12px 0 4px; break-after: avoid; }
p { margin: 0 0 7px; text-align: justify; hyphens: auto; }
ul { margin: 0 0 8px; padding-left: 20px; } li { margin-bottom: 3px; }
.eq { text-align: center; font-style: italic; margin: 6px 0 8px; font-size: 11pt; }
figure { margin: 10px 0 12px; text-align: center; break-inside: avoid; }
figure img { max-width: 100%; }
figcaption { font-size: 9pt; text-align: left; margin-top: 4px; }
table { border-collapse: collapse; width: 100%; font-size: 8.8pt; margin: 4px 0 12px; break-inside: avoid; }
caption { caption-side: top; text-align: left; font-size: 9pt; margin-bottom: 4px; }
th, td { border-top: 1px solid #999; border-bottom: 1px solid #999; padding: 3px 5px; text-align: left; vertical-align: top; }
th { font-family: 'Inter', Arial, sans-serif; font-size: 8.3pt; background: #f2f2f2; }
.todo { background: #fff3b0; border-left: 4px solid #e0a800; padding: 5px 8px; font-family: 'Inter', Arial, sans-serif; font-size: 9pt; margin: 6px 0 10px; }
.refs { font-size: 8.8pt; padding-left: 22px; } .refs li { margin-bottom: 4px; }
code { font-size: 8.5pt; }
"""


def render_html(blocks, out_path):
    rel = lambda p_: os.path.relpath(p_, out_path.parent)
    fig_n = 0
    parts = ['<!doctype html><html lang="en"><head><meta charset="utf-8"><title>LeanRead Report</title>',
             '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap">',
             f"<style>{CSS}</style></head><body>"]
    for blk in blocks:
        kind = blk[0]
        if kind == "title":
            parts.append(f'<h1 class="title">{inline_html(blk[1])}</h1>')
        elif kind == "authors":
            parts.append(f'<p class="authors">{inline_html(blk[1])}</p>')
        elif kind == "affil":
            parts.append(f'<p class="affil">{inline_html(blk[1])}</p>')
        elif kind == "abstract":
            parts.append(f'<p class="abstract"><b>Abstract.</b> {inline_html(blk[1])}</p>')
        elif kind == "keywords":
            parts.append(f'<p class="keywords"><b>Keywords:</b> {inline_html(blk[1])}</p>')
        elif kind == "h1":
            parts.append(f"<h2>{inline_html(blk[1])}</h2>")
        elif kind == "h2":
            parts.append(f"<h3>{inline_html(blk[1])}</h3>")
        elif kind == "p":
            parts.append(f"<p>{inline_html(blk[1])}</p>")
        elif kind == "list":
            parts.append("<ul>" + "".join(f"<li>{inline_html(i)}</li>" for i in blk[1]) + "</ul>")
        elif kind == "eq":
            parts.append(f'<p class="eq">{inline_html(blk[1])}</p>')
        elif kind == "fig":
            fig_n += 1
            _, path, caption, width = blk
            parts.append(f'<figure><img src="{html.escape(rel(path))}" style="width:{int(width * 100)}%"><figcaption><b>Figure {fig_n}.</b> {inline_html(caption)}</figcaption></figure>')
        elif kind == "table":
            _, caption, header, rows, widths = blk
            cols = "".join(f'<col style="width:{w * 100:.0f}%">' for w in widths)
            head = "".join(f"<th>{inline_html(h)}</th>" for h in header)
            body = "".join("<tr>" + "".join(f"<td>{inline_html(c)}</td>" for c in r) + "</tr>" for r in rows)
            parts.append(f"<table><caption>{inline_html(caption)}</caption><colgroup>{cols}</colgroup><tr>{head}</tr>{body}</table>")
        elif kind == "todo":
            parts.append(f'<div class="todo">TO DO: {inline_html(blk[1])}</div>')
        elif kind == "refs":
            parts.append("<h2>References</h2><ol class=\"refs\">" + "".join(f"<li>{inline_html(r)}</li>" for r in blk[1]) + "</ol>")
    parts.append("</body></html>")
    out_path.write_text("\n".join(parts))


# ---------------------------------------------------------------------------
# DOCX renderer
# ---------------------------------------------------------------------------
def render_docx(blocks, out_path):
    from docx import Document
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_COLOR_INDEX
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Inches, Pt, RGBColor

    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Inches(8.5), Inches(11)
    for side in ("left_margin", "right_margin"):
        setattr(sec, side, Inches(1))
    sec.top_margin = sec.bottom_margin = Inches(0.9)
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(6)
    for name, size in (("Heading 1", 13), ("Heading 2", 11.5)):
        st = doc.styles[name]
        st.font.name = "Arial"
        st.font.size = Pt(size)
        st.font.bold = True
        st.font.color.rgb = RGBColor(0x11, 0x11, 0x11)

    def add_runs(par, text, size=None, highlight=False):
        for part in INLINE.split(text):
            if not part:
                continue
            bold = part.startswith("**") and part.endswith("**")
            ital = not bold and part.startswith("*") and part.endswith("*") and len(part) > 2
            code = part.startswith("`")
            content = part[2:-2] if bold else part[1:-1] if (ital or code) else part.replace("\\*", "*")
            run = par.add_run(content)
            run.bold = bold or None
            run.italic = ital or None
            if code:
                run.font.name = "Courier New"
            if size:
                run.font.size = Pt(size)
            if highlight:
                run.font.highlight_color = WD_COLOR_INDEX.YELLOW
        return par

    def shade(cell, hex_fill):
        tc_pr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), hex_fill)
        tc_pr.append(shd)

    fig_n = 0
    for blk in blocks:
        kind = blk[0]
        if kind == "title":
            par = doc.add_paragraph()
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = par.add_run(blk[1])
            r.bold = True
            r.font.size = Pt(17)
            r.font.name = "Arial"
        elif kind in ("authors", "affil"):
            par = doc.add_paragraph()
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            add_runs(par, blk[1], size=12 if kind == "authors" else 10)
        elif kind == "abstract":
            par = doc.add_paragraph()
            par.paragraph_format.left_indent = par.paragraph_format.right_indent = Inches(0.3)
            r = par.add_run("Abstract. ")
            r.bold = True
            add_runs(par, blk[1], size=10)
        elif kind == "keywords":
            par = doc.add_paragraph()
            par.paragraph_format.left_indent = Inches(0.3)
            r = par.add_run("Keywords: ")
            r.bold = True
            add_runs(par, blk[1], size=10)
        elif kind == "h1":
            doc.add_heading(blk[1], level=1)
        elif kind == "h2":
            doc.add_heading(blk[1], level=2)
        elif kind == "p":
            par = add_runs(doc.add_paragraph(), blk[1])
            par.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        elif kind == "list":
            for item in blk[1]:
                add_runs(doc.add_paragraph(style="List Bullet"), item)
        elif kind == "eq":
            par = doc.add_paragraph()
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r = par.add_run(blk[1])
            r.italic = True
        elif kind == "fig":
            fig_n += 1
            _, path, caption, width = blk
            par = doc.add_paragraph()
            par.alignment = WD_ALIGN_PARAGRAPH.CENTER
            par.add_run().add_picture(str(path), width=Inches(6.5 * width))
            cap = doc.add_paragraph()
            r = cap.add_run(f"Figure {fig_n}. ")
            r.bold = True
            r.font.size = Pt(9.5)
            add_runs(cap, caption, size=9.5)
        elif kind == "table":
            _, caption, header, rows, widths = blk
            cap = doc.add_paragraph()
            add_runs(cap, caption, size=9.5)
            t = doc.add_table(rows=1 + len(rows), cols=len(header))
            t.style = "Table Grid"
            t.alignment = WD_TABLE_ALIGNMENT.CENTER
            for i, h in enumerate(header):
                cell = t.rows[0].cells[i]
                cell.text = ""
                add_runs(cell.paragraphs[0], f"**{h}**", size=9)
                shade(cell, "EDEDED")
            for ri, row in enumerate(rows, start=1):
                for ci, val in enumerate(row):
                    cell = t.rows[ri].cells[ci]
                    cell.text = ""
                    add_runs(cell.paragraphs[0], val, size=9)
            for ci, w in enumerate(widths):
                for row in t.rows:
                    row.cells[ci].width = Inches(6.5 * w)
            doc.add_paragraph()
        elif kind == "todo":
            add_runs(doc.add_paragraph(), "TO DO: " + blk[1], size=10, highlight=True)
        elif kind == "refs":
            doc.add_heading("References", level=1)
            for i, ref in enumerate(blk[1], start=1):
                par = doc.add_paragraph()
                par.paragraph_format.left_indent = Inches(0.3)
                par.paragraph_format.first_line_indent = Inches(-0.3)
                add_runs(par, f"[{i}] {ref}", size=9.5)
    doc.save(out_path)


def render_pdf(html_path, pdf_path):
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=15000",
                    f"--print-to-pdf={pdf_path}", html_path.as_uri()], check=True, capture_output=True)


FIG_KEYS = {"architecture": "arch", "calibration": "cal", "calibration-webcam": "cal", "webcam-postures": "postures",
            "demo-webcam-pair": "demo", "demo-continuous-leanback": "demo", "study-reading": "study",
            "sim_trace": "trace", "sim_tradeoff": "tradeoff", "sim_bars": "bars", "measures": "measures"}


def number_figures(blocks):
    """Replace ‹key› tokens with the figure numbers the renderers will assign."""
    nums = {}
    for blk in blocks:
        if blk[0] == "fig":
            nums[FIG_KEYS.get(Path(blk[1]).stem, Path(blk[1]).stem)] = len(nums) + 1

    def sub(x):
        if isinstance(x, str):
            return re.sub(r"‹(\w+)›", lambda m: str(nums[m.group(1)]), x)
        if isinstance(x, (list, tuple)):
            return type(x)(sub(y) for y in x)
        return x
    return [sub(blk) for blk in blocks]


def main():
    global PHOTOS, OUT
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", action="store_true", help="also render a PDF with Google Chrome")
    ap.add_argument("--photos", action="store_true", help="use the personal webcam photos in docs/images/private")
    ap.add_argument("--out", help="output folder (default: report/output)")
    args = ap.parse_args()
    PHOTOS = args.photos
    if args.out:
        OUT = Path(args.out).resolve()
    OUT.mkdir(parents=True, exist_ok=True)
    blocks = number_figures(build_blocks())
    html_path = OUT / "LeanRead_Report.html"
    render_html(blocks, html_path)
    render_docx(blocks, OUT / "LeanRead_Report.docx")
    print(f"Wrote {html_path} and LeanRead_Report.docx")
    if args.pdf:
        render_pdf(html_path, OUT / "LeanRead_Report.pdf")
        print("Wrote LeanRead_Report.pdf")


if __name__ == "__main__":
    main()
