# Reading-anchor drift test

`tests/browser/anchor_drift.mjs` drives the live demo in headless Chrome using the simulator. At three scroll positions, it marks the character under the anchor line (one-third down the reading pane, at the start of a line). It then makes the simulated reader lean back (text grows) and then lean in (text shrinks), and measures how far the marked character moved vertically on screen.

| Anchoring | Policy | Vertical drift of the reader’s character (px) |
|---|---|---|
| On | Continuous | 6, 2, 0, 10, 4, 5 (max 10) |
| On | Discrete | 0, 0, 0, 1 (max 1) |
| Off | Continuous | 398, 141, 763, 333, 1360, 196 |
| Off | Discrete | 278, 158, 668, 333, 1088, 258 |

For one discrete scroll position (600 px), the test probe fell into the gap between two paragraphs, so that pair is excluded. The app itself probes nearby lines in that case. Without anchoring, the line being read leaves the screen entirely in most cases (the pane is about 760 px tall).
