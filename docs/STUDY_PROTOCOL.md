# LeanRead study protocol

**Design:** within-subjects, one factor (interface: static / continuous / discrete), 3 levels. The condition order is fully counterbalanced: 6 orders, assigned from the participant number. Passages are always shown in the same order (lighthouses → honeybees → bicycle), so each passage is paired with different conditions across participants.

**Duration:** about 20 minutes per participant.

**Recommended N:** a multiple of 6 (6, 12, 18) so that every order is used equally often.

## Equipment

- A laptop with a built-in webcam, running Chrome, at a normal desk.
- A chair with a backrest that allows leaning back.
- Even lighting on the participant’s face (avoid a bright window behind them).
- LeanRead running locally (`python3 -m http.server 8000` → http://localhost:8000).

## Before the participant arrives

1. Start the server, open the app, and do one test run with the camera.
2. Decide the participant’s ID and number (P01 = 1, P02 = 2, …).
3. Make sure the browser’s download folder is easy to find.

## Session script

1. **Welcome and consent (2 min).** Explain the study:
   > “This study is about reading on a laptop. You’ll read three short passages, each with a different version of a reading interface. While you read, prompts on screen will ask you to sit upright, lean back or lean in. After each passage I’ll ask a few questions about it and about the interface. The webcam is used only to estimate how far you are from the screen. No video is recorded or saved. You can stop at any time.”

   Get verbal or written consent.
2. **Setup (2 min).** Open **User study**, enter the ID and number, tick consent, and click *Begin study*. Start the camera and check that the *Face tracked* pill is green.
3. **Calibration (2 min).** Ask the participant to sit upright, lean in, and lean back, holding each posture while you press *Capture*. Let them choose a comfortable text size while upright.
4. **Practice (1 min).** A short passage with posture cues, so they get used to the prompts.
5. **Three trials (≈ 4 min each).** For each interface:
   - The intro screen says “Interface N of 3”. Don’t tell the participant which policy it is.
   - They read and follow the posture cues; *Done reading* unlocks after 20 s.
   - Then 3 comprehension questions, 5 Likert items and the 10 SUS items.
6. **Final questions (1 min).** Preference ranking and optional comments.
7. **Save.** The JSON file downloads automatically. Move it to `study-data/`. If the download fails, use *Download data again*. If the browser crashed, the home page offers to download the autosaved copy.
8. **Debrief (optional).** Tell them which interface was which, and note any verbal comments.

## After all sessions

```bash
python3 analysis/analyze.py
```

This writes `analysis/output/study/results.md` (descriptives, Friedman tests, Holm-corrected Wilcoxon tests), `trials.csv`, and the figures `measures.png` and `preference.png`.

## Notes

- Never put simulator sessions in `study-data/`. The analysis prints a warning if it finds any.
- If a participant cannot lean back (chair without a backrest), note it. The *back_compliance_pct* measure shows how much of each “lean back” cue they actually spent in the far zone.
