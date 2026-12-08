# Simulation results (40 synthetic runs, seed 518)

Mean ± SD across runs. Each run is a 160 s reading session following the study’s posture-cue schedule.

| Policy | Resize events/min | Resize episodes/min | Resizes/min while holding still | Legibility error (%) | Time legible (%) | Latency to new posture (s) |
|---|---|---|---|---|---|---|
| static | 0.0 ± 0.0 | 0.0 ± 0.0 | 0.00 ± 0.00 | 19.7 ± 2.5 | 29.1 ± 4.8 | n/a |
| continuous | 55.2 ± 10.0 | 8.6 ± 3.5 | 11.05 ± 7.45 | 2.2 ± 0.6 | 99.8 ± 0.4 | 1.42 ± 0.27 |
| discrete | 3.0 ± 0.6 | 3.0 ± 0.6 | 0.01 ± 0.07 | 3.6 ± 0.7 | 94.5 ± 0.6 | 2.02 ± 0.27 |
| continuous_no_deadband | 246.8 ± 45.6 | 25.4 ± 5.6 | 214.35 ± 46.32 | 1.5 ± 0.6 | 100.0 ± 0.0 | 1.31 ± 0.29 |
| discrete_no_hysteresis | 4.1 ± 0.0 | 3.7 ± 0.6 | 0.00 ± 0.00 | 2.0 ± 0.6 | 99.1 ± 0.4 | 1.20 ± 0.24 |

## Scenario B: holding still on the mid/far zone boundary (60 s)

| Policy | Resizes per minute |
|---|---|
| static | 0.0 ± 0.0 |
| continuous | 12.8 ± 11.5 |
| discrete | 0.0 ± 0.0 |
| continuous_no_deadband | 231.3 ± 65.2 |
| discrete_no_hysteresis | 73.7 ± 22.3 |

Definitions: a resize event is any change of the rendered font size (0.5 px steps, i.e. one reflow). An episode groups events less than 0.5 s apart. “While holding still” counts events more than 3 s after a posture change. Legibility error is |rendered scale ÷ ideal scale − 1|, where the ideal scale keeps the text’s visual angle constant. Time legible is the share of time with error ≤ 15 %. Latency is the time from a posture cue until the text is within 10 % of the size ideal for the new posture; it includes the 1–2.5 s the simulated body takes to move, and is undefined for static.
