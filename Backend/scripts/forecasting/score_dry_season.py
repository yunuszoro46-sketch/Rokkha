"""
How does the delivered model behave in December to March, the months it was never tested on?

Scores it on every satellite pass of the winters 2021-22 to 2025-26 (rules: data/ml/experiments/m07_protocol.json's
thresholds, nothing tuned here). A score needs real floods: with too few, only the false alarms can be judged, and the
answer to "is winter tested?" stays no. Writes data/ml/experiments/m07_dry_season.json.

Usage (from the Backend folder):  python scripts/forecasting/score_dry_season.py [--database NAME --uri URI]
"""

import argparse
import json
from bisect import bisect_left
from datetime import date

import numpy as np
import xgboost

from build_history import DATA, FEATURE_NAMES, MongoClient, as_row, base, build_features, has_required_inputs, series, settings

ENOUGH_FLOODS = 30


def winter_passes(minimum):
    rows = json.loads((DATA / "labels" / "dry_season_observations.json").read_text())["districts"]
    return {d["pcode"]: [(date.fromisoformat(r[0]), r[2]) for r in d["rows"] if r[1] >= minimum] for d in rows}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--uri", default=settings.MONGODB_URI)
    parser.add_argument("--database", default=settings.MONGODB_DATABASE)
    args = parser.parse_args()
    labels = json.loads((DATA / "labels" / "district_flood_observations.json").read_text())
    static = {r["pcode"]: r for r in json.loads((DATA / "ml" / "district_static.json").read_text())["districts"]}
    minimum, share = labels["label_rule"]["min_observed_share"], labels["label_rule"]["flooded_share_threshold"]
    winter = winter_passes(minimum)
    stored = {d["pcode"]: [(date.fromisoformat(r[0]), r[2]) for r in d["rows"] if r[1] >= minimum] for d in labels["districts"]}
    database = MongoClient(args.uri)[args.database]
    rain = series(database, "rain_daily", "precipitation_mm", "rain.json")
    river = series(database, "river_discharge_daily", "discharge_m3s", "river.json")
    meta = json.loads((DATA / "models" / "flood_model.meta.json").read_text())
    model = xgboost.Booster()
    model.load_model(DATA / "models" / "flood_model.json")

    rows, facts = [], []
    for p, r in sorted(static.items()):
        if not r["labelled"]:
            continue
        seen = sorted(dict(stored.get(p, []) + winter.get(p, [])).items())
        for day, flooded in winter.get(p, []):
            upto = bisect_left(seen, (day,))
            f = build_features(day, rain[r["rain_site_id"]], river[r["river_site_id"]], seen[max(0, upto - 40):upto], r)
            if has_required_inputs(f):
                rows.append(as_row(f, FEATURE_NAMES))
                facts.append((day, p, flooded >= share))
    chance = base.calibrate(base.predict(model, np.array(rows, dtype=float), FEATURE_NAMES), meta["calibration"])
    flood = np.array([f[2] for f in facts])
    winters = np.array([f[0].year + (f[0].month == 12) for f in facts])
    months = np.array([f[0].month for f in facts])

    def score(keep):
        c, y = chance[keep], flood[keep]
        out = {"passes": int(keep.sum()), "floods": int(y.sum()), "brier": round(float(np.mean((c - y) ** 2)), 5)}
        for name, t in (("watch", meta["alert_thresholds"]["watch"]), ("alert", meta["alert_thresholds"]["alert"])):
            out[name] = {"caught": int(((c >= t) & y).sum()), "missed": int(((c < t) & y).sum()), "false_alarms": int(((c >= t) & ~y).sum())}
        return out

    everything = np.ones(len(facts), dtype=bool)
    total = score(everything)
    result = {
        "model_version": meta["model_version"], "total": total,
        "by_winter": {f"{w - 1}-{str(w)[2:]}": score(winters == w) for w in sorted(set(winters))},
        "by_month": {str(m): score(months == m) for m in (12, 1, 2, 3) if (months == m).any()},
        "floods": [{"date": f[0].isoformat(), "pcode": f[1], "chance": round(float(c), 4)} for f, c in zip(facts, chance) if f[2]],
        "enough_floods_to_test": total["floods"] >= ENOUGH_FLOODS,
        "decision": "VALIDATED_MONTHS stays April to November",
    }
    (DATA / "ml" / "experiments" / "m07_dry_season.json").write_text(json.dumps(result, indent=1) + "\n")
    print(json.dumps(result, indent=1)[:3500])


if __name__ == "__main__":
    main()
