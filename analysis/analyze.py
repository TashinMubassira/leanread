"""Analyze LeanRead user-study logs.

Reads every session JSON downloaded by the study app, computes per-trial
measures, compares the three conditions within subjects, and writes tables,
figures and a Markdown summary.

Usage:
    python3 analysis/analyze.py [--data study-data] [--out analysis/output/study]

Statistics: Friedman test across the three conditions (Kendall's W as effect
size) and pairwise Wilcoxon signed-rank tests with Holm correction. With fewer
than 3 complete participants only descriptive statistics are reported.
"""

import argparse
import json
from itertools import combinations
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy import stats

CONDITIONS = ["static", "continuous", "discrete"]
COLORS = {"static": "#6b6458", "continuous": "#2b6cb0", "discrete": "#d9692a"}
EPISODE_GAP_MS = 500

# measure -> (label, higher_is_better)
MEASURES = {
    "wpm": ("Reading speed (words/min)", True),
    "comprehension_pct": ("Comprehension (% correct)", True),
    "manual_zooms": ("Manual zoom actions", False),
    "compensatory_leans": ("Compensatory posture changes", False),
    "resize_episodes": ("Automatic resize episodes", None),
    "lk_readability": ("Readability (1–7)", True),
    "lk_comfort": ("Comfort (1–7)", True),
    "lk_distraction": ("Distraction (1–7)", False),
    "lk_lostPlace": ("Lost my place (1–7)", False),
    "lk_control": ("Sense of control (1–7)", True),
    "sus": ("SUS score (0–100)", True),
    "back_compliance_pct": ("Time in far zone during lean-back cue (%)", None),
}


def episodes(times):
    return sum(1 for i, t in enumerate(times) if i == 0 or t - times[i - 1] > EPISODE_GAP_MS)


def trial_rows(session, source):
    meta = session["meta"]
    mid_far = (meta.get("thresholds") or {}).get("midFar")
    ranking = (session.get("final") or {}).get("ranking") or []
    rows = []
    for t in session["trials"]:
        if t.get("practice") or t.get("readingMs") is None:
            continue
        ev = t["events"]
        policy_changes = [e["t"] for e in ev if e["type"] == "font_change" and e.get("cause") == "policy"]
        back = [s for s in t["samples"] if s[4] == "back" and s[1] is not None]
        quiz = t.get("quiz") or {}
        survey = t.get("survey") or {}
        lk = survey.get("likert") or {}
        row = {
            "participant": meta.get("participant"),
            "participant_number": meta.get("participantNumber"),
            "source": meta.get("source"),
            "file": source.name,
            "condition": t["condition"],
            "position": t.get("position"),
            "passage": t.get("passageId"),
            "reading_s": t["readingMs"] / 1000,
            "wpm": t["words"] / (t["readingMs"] / 60000),
            "comprehension_pct": 100 * quiz["correct"] / quiz["total"] if quiz.get("total") else np.nan,
            "manual_zooms": sum(e["type"] == "manual_zoom" for e in ev),
            "compensatory_leans": sum(e["type"] == "compensatory_lean" for e in ev),
            "resize_events": len(policy_changes),
            "resize_episodes": episodes(policy_changes),
            "back_compliance_pct": (100 * np.mean([s[1] > mid_far for s in back]) if back and mid_far else np.nan),
            "sus": survey.get("susScore", np.nan),
            "preference_rank": ranking.index(t["condition"]) + 1 if t["condition"] in ranking else np.nan,
        }
        for key, val in lk.items():
            row[f"lk_{key}"] = val
        rows.append(row)
    return rows


def holm(pvals):
    order = np.argsort(pvals)
    m = len(pvals)
    adj = np.empty(m)
    running = 0.0
    for rank, idx in enumerate(order):
        running = max(running, (m - rank) * pvals[idx])
        adj[idx] = min(1.0, running)
    return adj


def compare(df, measure):
    wide = df.pivot_table(index="participant", columns="condition", values=measure, aggfunc="mean")
    wide = wide.reindex(columns=CONDITIONS).dropna()
    n = len(wide)
    out = {"measure": measure, "n": n}
    if n < 3:
        return out, []
    try:
        chi2, p = stats.friedmanchisquare(*[wide[c] for c in CONDITIONS])
        out.update(friedman_chi2=chi2, friedman_p=p, kendall_w=chi2 / (n * (len(CONDITIONS) - 1)))
    except ValueError:
        out.update(friedman_chi2=np.nan, friedman_p=np.nan, kendall_w=np.nan)
    pairs = []
    for a, b in combinations(CONDITIONS, 2):
        diff = wide[a] - wide[b]
        if (diff == 0).all():
            pairs.append({"measure": measure, "a": a, "b": b, "W": np.nan, "p": 1.0})
            continue
        res = stats.wilcoxon(wide[a], wide[b])
        pairs.append({"measure": measure, "a": a, "b": b, "W": res.statistic, "p": res.pvalue})
    if pairs:
        adj = holm(np.array([p["p"] for p in pairs]))
        for p, a in zip(pairs, adj):
            p["p_holm"] = a
    return out, pairs


def plot_measures(df, path):
    keys = [k for k in MEASURES if k in df.columns and df[k].notna().any()]
    cols = 4
    rows = int(np.ceil(len(keys) / cols))
    fig, axes = plt.subplots(rows, cols, figsize=(3.2 * cols, 2.8 * rows))
    axes = np.atleast_1d(axes).ravel()
    for ax, key in zip(axes, keys):
        data = [df.loc[df.condition == c, key].dropna() for c in CONDITIONS]
        bp = ax.boxplot(data, patch_artist=True, widths=0.55, medianprops={"color": "#18263a"})
        for patch, c in zip(bp["boxes"], CONDITIONS):
            patch.set_facecolor(COLORS[c])
            patch.set_alpha(0.35)
        for i, (c, d) in enumerate(zip(CONDITIONS, data), start=1):
            jitter = np.random.default_rng(0).uniform(-0.12, 0.12, len(d))
            ax.scatter(np.full(len(d), i) + jitter, d, color=COLORS[c], s=16, zorder=3)
        ax.set_xticks([1, 2, 3], ["Static", "Cont.", "Disc."])
        ax.set_title(MEASURES[key][0], fontsize=9, loc="left")
        ax.spines[["top", "right"]].set_visible(False)
    for ax in axes[len(keys):]:
        ax.axis("off")
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def plot_ranking(df, path):
    ranks = df.drop_duplicates(["participant", "condition"]).pivot_table(index="condition", columns="preference_rank", values="participant", aggfunc="count").reindex(CONDITIONS).fillna(0)
    fig, ax = plt.subplots(figsize=(5, 2.8))
    left = np.zeros(len(CONDITIONS))
    shades = {1: "#18263a", 2: "#8a97a8", 3: "#d8d1c4"}
    for rank in sorted(ranks.columns):
        vals = ranks[rank].values
        ax.barh(["Static", "Continuous", "Discrete"], vals, left=left, color=shades.get(int(rank), "#ccc"), label=f"Ranked {int(rank)}")
        left += vals
    ax.set_xlabel("Participants")
    ax.legend(frameon=False, fontsize=8, ncol=3, loc="lower right", bbox_to_anchor=(1, 1))
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(path, dpi=200)
    plt.close(fig)


def fmt_p(p):
    if p is None or (isinstance(p, float) and np.isnan(p)):
        return "–"
    return "< .001" if p < 0.001 else f"{p:.3f}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(Path(__file__).resolve().parent.parent / "study-data"))
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent / "output" / "study"))
    args = ap.parse_args()
    data_dir, out = Path(args.data), Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    files = sorted(data_dir.glob("*.json"))
    if not files:
        raise SystemExit(f"No session files found in {data_dir}. Run the study and put the downloaded JSON files there.")
    rows = []
    for f in files:
        rows += trial_rows(json.loads(f.read_text()), f)
    df = pd.DataFrame(rows)
    simulated = df["source"].eq("simulator").any()
    df.to_csv(out / "trials.csv", index=False)

    measures = [m for m in MEASURES if m in df.columns]
    summary = df.groupby("condition")[measures].agg(["mean", "std", "median"]).reindex(CONDITIONS)
    summary.to_csv(out / "summary_by_condition.csv")

    tests, pairs = [], []
    for m in measures:
        t, p = compare(df, m)
        tests.append(t)
        pairs += p
    pd.DataFrame(tests).to_csv(out / "friedman.csv", index=False)
    pd.DataFrame(pairs).to_csv(out / "pairwise_wilcoxon.csv", index=False)

    plot_measures(df, out / "measures.png")
    if df["preference_rank"].notna().any():
        plot_ranking(df, out / "preference.png")

    n = df["participant"].nunique()
    lines = [f"# User study results (N = {n})", ""]
    if simulated:
        lines += ["> **Warning:** some sessions used the simulator instead of a webcam. Do not report them as participant data.", ""]
    lines += ["| Measure | Static | Continuous | Discrete | Friedman χ² (p) | Kendall’s W |", "|---|---|---|---|---|---|"]
    test_by = {t["measure"]: t for t in tests}
    for m in measures:
        cells = []
        for c in CONDITIONS:
            mean, sd = summary.loc[c, (m, "mean")], summary.loc[c, (m, "std")]
            cells.append("–" if np.isnan(mean) else f"{mean:.1f} ± {0 if np.isnan(sd) else sd:.1f}")
        t = test_by[m]
        fr = f"{t['friedman_chi2']:.2f} ({fmt_p(t['friedman_p'])})" if "friedman_chi2" in t and not np.isnan(t["friedman_chi2"]) else "–"
        w = f"{t['kendall_w']:.2f}" if "kendall_w" in t and not np.isnan(t["kendall_w"]) else "–"
        lines.append(f"| {MEASURES[m][0]} | {' | '.join(cells)} | {fr} | {w} |")
    sig = [p for p in pairs if p.get("p_holm", 1) < 0.05]
    lines += ["", "Values are mean ± SD across participants.", ""]
    if n < 3:
        lines.append("Fewer than 3 complete participants: inferential statistics were skipped.")
    elif sig:
        lines.append("Significant pairwise differences (Wilcoxon, Holm-corrected p < .05):")
        lines += [f"- {MEASURES[p['measure']][0]}: {p['a']} vs {p['b']}, p = {fmt_p(p['p_holm'])}" for p in sig]
    else:
        lines.append("No pairwise difference reached significance after Holm correction.")
    if df["preference_rank"].notna().any():
        first = df[df.preference_rank == 1].condition.value_counts().reindex(CONDITIONS).fillna(0).astype(int)
        lines += ["", "Ranked first by: " + ", ".join(f"{c} {first[c]}" for c in CONDITIONS)]
    (out / "results.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines))
    print(f"\nTables and figures written to {out}")


if __name__ == "__main__":
    main()
