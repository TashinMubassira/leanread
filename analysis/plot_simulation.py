"""Figures for the simulation results (run analysis/simulate.mjs first).

Usage: python3 analysis/plot_simulation.py
Writes PNGs to analysis/output/figures/.
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

OUT = Path(__file__).parent / "output"
FIG = OUT / "figures"
FIG.mkdir(parents=True, exist_ok=True)

COLORS = {"static": "#6b6458", "continuous": "#2b6cb0", "discrete": "#d9692a",
          "continuous_no_deadband": "#9cc0e6", "discrete_no_hysteresis": "#f2b48a"}
LABELS = {"static": "Static", "continuous": "Continuous", "discrete": "Discrete",
          "continuous_no_deadband": "Continuous\n(no deadband)", "discrete_no_hysteresis": "Discrete\n(no hysteresis)"}
SHORT = {"static": "Static", "continuous": "Cont.", "discrete": "Disc.",
         "continuous_no_deadband": "Cont.\nno dead-\nband", "discrete_no_hysteresis": "Disc.\nno hyst-\neresis"}
plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False})


def trace_figure():
    df = pd.read_csv(OUT / "simulation_trace.csv")
    t = df["t"] / 1000
    fig, (a1, a2) = plt.subplots(2, 1, figsize=(7.2, 4.6), sharex=True, gridspec_kw={"height_ratios": [1, 1.2]})
    a1.plot(t, df["rTrue"], color="#b9b1a3", lw=1.2, label="True distance")
    a1.plot(t, df["rEst"], color="#18263a", lw=1.2, label="Estimated (One Euro)")
    a1.set_ylabel("Relative distance")
    a1.legend(loc="lower right", bbox_to_anchor=(1, 1), frameon=False, ncol=2, fontsize=8.5)
    for pol in ["static", "continuous", "discrete"]:
        a2.plot(t, df[pol], color=COLORS[pol], lw=1.8, label=LABELS[pol], drawstyle="steps-post")
    a2.set_ylabel("Font size (px)")
    a2.set_xlabel("Time (s)")
    a2.legend(loc="lower right", bbox_to_anchor=(1, 1), frameon=False, ncol=3, fontsize=8.5)
    # shade cue segments
    seg = 20
    cues = df.groupby(df["t"] // (seg * 1000))["cue"].first().tolist()
    for i, cue in enumerate(cues):
        for ax in (a1, a2):
            if cue == "back":
                ax.axvspan(i * seg, (i + 1) * seg, color="#cfe0f2", alpha=0.5, lw=0)
            elif cue == "in":
                ax.axvspan(i * seg, (i + 1) * seg, color="#f3d9c6", alpha=0.5, lw=0)
    fig.suptitle("Example simulated session (blue band = lean-back cue, orange band = lean-in cue)", fontsize=10, x=0.01, ha="left")
    fig.tight_layout()
    fig.savefig(FIG / "sim_trace.png", dpi=200)
    plt.close(fig)


def tradeoff_figure():
    s = pd.read_csv(OUT / "simulation_summary.csv")
    fig, ax = plt.subplots(figsize=(6.0, 4.0))
    for _, r in s.iterrows():
        p = r["policy"]
        ax.errorbar(r["resize_episodes_per_min_mean"], r["legibility_error_pct_mean"],
                    xerr=r["resize_episodes_per_min_sd"], yerr=r["legibility_error_pct_sd"],
                    fmt="o", ms=9, color=COLORS[p], capsize=3)
        offset = {"static": (10, -4), "continuous": (-10, 12), "discrete": (-20, 12),
                  "continuous_no_deadband": (-60, -22), "discrete_no_hysteresis": (-30, -22)}[p]
        ax.annotate(LABELS[p].replace("\n", " "), (r["resize_episodes_per_min_mean"], r["legibility_error_pct_mean"]),
                    textcoords="offset points", xytext=offset, fontsize=8.5)
    ax.set_xscale("symlog", linthresh=1)
    ax.set_ylim(-3, 23.5)
    ax.axhline(0, color="#d8d1c4", lw=0.8)
    ax.set_xlabel("Resize episodes per minute (less = more stable)")
    ax.set_ylabel("Legibility error % (less = more readable)")
    ax.set_title("Responsiveness vs. visual stability", loc="left", fontsize=10)
    fig.tight_layout()
    fig.savefig(FIG / "sim_tradeoff.png", dpi=200)
    plt.close(fig)


def bars_figure():
    s = pd.read_csv(OUT / "simulation_summary.csv").set_index("policy")
    b = pd.read_csv(OUT / "simulation_boundary.csv").set_index("policy")
    order = ["static", "continuous", "discrete", "continuous_no_deadband", "discrete_no_hysteresis"]
    panels = [
        ("time_legible_pct", "Time legible (%)", s),
        ("steady_resizes_per_min", "Resizes/min while holding a posture", s),
        ("resizes_per_min", "Resizes/min on a zone boundary", b),
    ]
    fig, axes = plt.subplots(1, 3, figsize=(10, 3.4))
    for ax, (m, title, df) in zip(axes, panels):
        means = [df.loc[p, f"{m}_mean"] for p in order]
        sds = [df.loc[p, f"{m}_sd"] for p in order]
        ax.bar(range(len(order)), means, yerr=sds, color=[COLORS[p] for p in order], capsize=3)
        ax.set_xticks(range(len(order)), [SHORT[p] for p in order], fontsize=8)
        ax.set_title(title, fontsize=10, loc="left")
    fig.tight_layout()
    fig.savefig(FIG / "sim_bars.png", dpi=200)
    plt.close(fig)


if __name__ == "__main__":
    trace_figure()
    tradeoff_figure()
    bars_figure()
    print(f"Figures written to {FIG}")
