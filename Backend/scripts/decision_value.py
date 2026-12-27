"""
What is a Rokkha warning worth to somebody who must decide whether to act?

The standard "cost-loss" test for warnings (Richardson 2000). Acting early costs C. Being flooded without having acted
loses L. The share C / L is all that matters: 0.1 means acting costs a tenth of what it saves.

Value 1 = as good as knowing every flood in advance. Value 0 = no better than the best fixed habit (always act, or
never act). For each share the user picks whichever level (watch or alert) serves them best; the simple rule gets the
same freedom, so the comparison is fair. Uses only the published results in data/ml/experiments/experiments.json; no
model is run and no threshold is changed.

Run from the Backend folder:  python scripts/decision_value.py
"""

import json
from pathlib import Path

ML = Path(__file__).resolve().parents[1] / "data" / "ml"
SHARES = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5]
MODEL = "A. XGBoost, production settings (retrained)"
SIMPLE = "persistence (baseline)"
PERIODS = {"test_2023_2024": "2023–2024 test", "check_2025": "2025 check"}


def value(caught: int, missed: int, false_alarms: int, rows: int, share: float) -> float:
    """Relative economic value of one warning rule for a user whose cost is `share` of their loss."""
    floods = caught + missed
    spent = (caught + false_alarms) * share + missed
    best_habit = min(rows * share, floods)
    return (best_habit - spent) / (best_habit - floods * share)


def best(result: dict, share: float) -> tuple[float, str]:
    options = [(value(r["floods_caught"], r["floods_missed"], r["false_alarms"], result["rows"], share), level)
               for level, r in (("watch", result["at_watch"]), ("alert", result["at_alert"]))]
    top = max(options)
    return top if top[0] > 0 else (0.0, "neither")


def table() -> dict:
    candidates = json.loads((ML / "experiments" / "experiments.json").read_text())["candidates"]
    out = {}
    for period in PERIODS:
        out[period] = []
        for share in SHARES:
            (model, level), (simple, _) = best(candidates[MODEL][period], share), best(candidates[SIMPLE][period], share)
            out[period].append({"cost_share": share, "model": round(model, 2), "model_level": level, "simple_rule": round(simple, 2)})
    return out


def main() -> None:
    results = table()
    lines = ["# What a warning is worth: cost-loss test", "",
             "Written by `scripts/decision_value.py`; do not edit by hand.", "",
             "Acting early costs C; being flooded unprepared loses L. **Value 1** = as good as knowing every flood in advance. "
             "**Value 0** = no better than always acting or never acting. The simple rule is \"flooded if the latest "
             "satellite pass saw flooding\", with its own best level for each row."]
    for period, name in PERIODS.items():
        lines += ["", f"## {name}", "", "| Cost of acting, as a share of the loss | Rokkha | Best level to act on | Simple rule |", "|---|---|---|---|"]
        lines += [f"| {r['cost_share']:.0%} | {r['model']:.2f} | {r['model_level']} | {r['simple_rule']:.2f} |" for r in results[period]]
    lines += ["", "## Read with care", "",
              "- A look back at past years, not money saved by real users: nobody has acted on Rokkha in a flood yet.",
              "- \"Loss\" here means loss that acting early fully prevents. Real actions prevent only part of it, so real value is lower.",
              "- The events are district-days on which a satellite pass saw flooding, not households or taka.",
              "- Few floods (109 and 83), so small differences between the columns are not certain.",
              "- Much of the value comes from floods that continue. For brand-new floods it is much lower (see `data/models/README.md`)."]
    (ML / "DECISION_VALUE.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    (ML / "decision_value.json").write_text(json.dumps(results, indent=2) + "\n")
    print("\n".join(lines[8:]))


if __name__ == "__main__":
    main()
