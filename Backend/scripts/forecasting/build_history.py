"""
Historical replay: what the flood model says about every past day, using only data dated before that day.

Without it the map and the district page have nothing to show for an old flood. No replayed day is scored by a
model that learned from that day's year:
    2016-2021   the delivered recipe trained again with that year left out (thresholds and calibration year unchanged)
    2022        the delivered model; 2022 set its thresholds, so it flatters the model a little
    2023 on     the delivered model, which never saw these years

Reads the database named in Backend/.env (read only) and, when present, data/ml/dry_season/ for December to February.
Writes data/history/replay_<year>.json, read by app/modules/history/replay.py.

Usage (from the Backend folder):  python scripts/forecasting/build_history.py [--database NAME --uri URI]
"""

import argparse
import json
import sys
from bisect import bisect_left
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import xgboost

BACKEND = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BACKEND), str(BACKEND / "scripts")]

import train_flood_model as base  # noqa: E402
from pymongo import MongoClient  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.modules.prediction.features import FEATURE_NAMES, as_row, build_features, has_required_inputs  # noqa: E402

DATA = BACKEND / "data"
OUT = DATA / "history"
# How each stored number is scaled to a whole number, to keep the files small.
SCALE = {"rain_1d": 1, "rain_3d": 1, "rain_7d": 1, "rain_30d": 1, "river_change_3d": 100, "river_vs_30d_mean": 100}


def series(database, collection, field, extra):
    out = defaultdict(dict)
    for d in database[collection].find({}, {"_id": 0, "site_id": 1, "date": 1, field: 1}):
        out[d["site_id"]][d["date"].date()] = d.get(field)
    path = DATA / "ml" / "dry_season" / extra
    if path.exists():
        for site, days in json.loads(path.read_text())["series"].items():
            for day, value in days.items():
                out[site].setdefault(date.fromisoformat(day), value)
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--uri", default=settings.MONGODB_URI)
    parser.add_argument("--database", default=settings.MONGODB_DATABASE)
    args = parser.parse_args()

    labels = json.loads((DATA / "labels" / "district_flood_observations.json").read_text())
    static = {r["pcode"]: r for r in json.loads((DATA / "ml" / "district_static.json").read_text())["districts"]}
    database = MongoClient(args.uri)[args.database]
    rain = series(database, "rain_daily", "precipitation_mm", "rain.json")
    river = series(database, "river_discharge_daily", "discharge_m3s", "river.json")
    minimum = labels["label_rule"]["min_observed_share"]
    passes = {d["pcode"]: sorted((date.fromisoformat(r[0]), r[2]) for r in d["rows"] if r[1] >= minimum) for d in labels["districts"]}
    pcodes = [p for p, r in sorted(static.items()) if r["labelled"]]

    meta = json.loads((DATA / "models" / "flood_model.meta.json").read_text())
    delivered = xgboost.Booster()
    delivered.load_model(DATA / "models" / "flood_model.json")

    # The delivered recipe with one learning year left out.
    table = base.load_table(DATA / "ml" / "training_table.csv")
    X, y, year = table["X"], table["y"], table["year"]
    settings_used = {k: v for k, v in meta["settings"].items() if k not in ("rounds", "chosen_by", "nthread")}

    def without(held):
        keep = (year <= 2021) & (year != held)
        booster = xgboost.train({**settings_used, "nthread": 1}, base.matrix(X[keep], FEATURE_NAMES, y[keep]), meta["settings"]["rounds"])
        check = year == 2022
        return booster, base.calibration_curve(y[check], base.predict(booster, X[check], FEATURE_NAMES))

    with ThreadPoolExecutor(6) as pool:
        held_out = dict(zip(range(2016, 2022), pool.map(without, range(2016, 2022))))

    last_rain = max(max(rain[static[p]["rain_site_id"]]) for p in pcodes)
    OUT.mkdir(parents=True, exist_ok=True)

    for y0 in range(2016, last_rain.year + 1):
        booster, curve = held_out.get(y0, (delivered, meta["calibration"]))
        keys, rows, facts = [], [], []
        day, end = date(y0, 1, 1), min(date(y0, 12, 31), last_rain + timedelta(days=1))
        while day <= end:
            for i, p in enumerate(pcodes):
                seen = passes[p]
                upto = bisect_left(seen, (day,))
                f = build_features(day, rain[static[p]["rain_site_id"]], river[static[p]["river_site_id"]], seen[max(0, upto - 40):upto], static[p])
                if has_required_inputs(f):
                    keys.append((day.isoformat(), i))
                    rows.append(as_row(f, FEATURE_NAMES))
                    facts.append(f)
            day += timedelta(days=1)
        if not rows:
            continue
        chance = base.calibrate(base.predict(booster, np.array(rows, dtype=float), FEATURE_NAMES), curve)
        days = {}
        for (text, i), c, f in zip(keys, chance, facts):
            d = days.setdefault(text, {name: [None] * len(pcodes) for name in ("chance", "river_flow", *SCALE)})
            d["chance"][i] = round(float(c) * 10000)
            d["river_flow"][i] = None if f["river_log_discharge"] is None else round(10 ** f["river_log_discharge"])
            for name, scale in SCALE.items():
                d[name][i] = None if f[name] is None else round(f[name] * scale)
        (OUT / f"replay_{y0}.json").write_text(json.dumps({
            "year": y0,
            "model": "delivered recipe, trained without this year" if y0 in held_out else "delivered model",
            "model_version": meta["model_version"],
            "learned_from_this_year": False,
            "used_for_thresholds": y0 == 2022,
            "chance_scale": 10000, "scale": SCALE, "pcodes": pcodes, "days": days,
        }, separators=(",", ":")))
        print(y0, len(days), "days", min(days), max(days), flush=True)


if __name__ == "__main__":
    main()
