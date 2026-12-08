"""Draws docs/images/architecture.png (system pipeline diagram)."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

INK, BLUE, ORANGE, PAPER, LINE = "#18263a", "#2b6cb0", "#d9692a", "#fffdf9", "#cfc8ba"

fig, ax = plt.subplots(figsize=(13.5, 4.8))
ax.set_xlim(0, 110)
ax.set_ylim(0, 42)
ax.axis("off")


def box(x, y, w, h, title, sub, color=INK, fill=PAPER):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.3,rounding_size=1.6", fc=fill, ec=color, lw=1.8))
    ax.text(x + w / 2, y + h - 2.6, title, ha="center", va="top", fontsize=10, fontweight="bold", color=INK)
    ax.text(x + w / 2, y + h - 6.2, sub, ha="center", va="top", fontsize=8, color="#4a5568", linespacing=1.3)


def arrow(x1, y1, x2, y2, color=INK, style="-|>", ls="-"):
    ax.add_patch(FancyArrowPatch((x1, y1), (x2, y2), arrowstyle=style, mutation_scale=14, color=color, lw=1.6, linestyle=ls))


# Main pipeline (top row)
y, h, w = 22, 15, 15.5
xs = [1, 19, 37, 55, 73, 91.5]
box(xs[0], y, w, h, "Webcam", "built-in laptop\ncamera, 640×480\n(never recorded)")
box(xs[1], y, w, h, "Face Landmarker", "MediaPipe, 478\nlandmarks per frame\n(in-browser, WASM)")
box(xs[2], y, w, h, "Distance", "eye-corner distance d\nr = d_upright / d\n(no camera intrinsics)")
box(xs[3], y, w, h, "One Euro filter", "removes jitter,\nlow lag on real\nposture changes")
box(xs[4], y, w, h, "Adaptation policy", "Static · Continuous\n· Discrete\n(near / mid / far)", color=BLUE)
box(xs[5], y, 17, h, "Text controller", "font-size = base ×\nscale × manual zoom\n+ reading anchoring", color=ORANGE)
for a, b in zip(xs[:-1], xs[1:]):
    arrow(a + w + 0.4, y + h / 2, b - 0.4, y + h / 2)

# Bottom row: calibration, user, logger, analysis
box(28, 2, 22, 13, "Calibration", "upright / lean in / lean back\n→ d_upright, zone thresholds,\nper-posture text scales", color=BLUE, fill="#eef4fb")
box(56, 2, 22, 13, "Study logger", "posture cues, 10 Hz samples,\nresizes, zooms, compensatory\nleans, quiz, SUS → JSON", fill="#f8f2ea")
box(84, 2, 24.5, 13, "Analysis", "analyze.py: Friedman, Wilcoxon\nsimulate.mjs: same policies on\nsynthetic posture traces", fill="#f8f2ea")
arrow(39, 15.4, 44.75, 21.6, color=BLUE)  # calibration -> distance
arrow(45, 15.4, 80.75, 21.6, color=BLUE)  # calibration -> policy
arrow(100, 21.6, 70, 15.4, color="#8a97a8", ls="--")  # text controller -> logger
arrow(78.4, 8.5, 83.6, 8.5, color="#8a97a8")
ax.text(1, 9, "Reader leans in / back\n→ text resizes,\nreading position kept", fontsize=9, color=INK, va="center", fontstyle="italic")

out = Path(__file__).parent / "images" / "architecture.png"
out.parent.mkdir(parents=True, exist_ok=True)
fig.savefig(out, dpi=200, bbox_inches="tight", facecolor="white")
print(out)
