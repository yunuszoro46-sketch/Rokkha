"""
Does a 5-day watch signal (forecast rain, river flow) come before new floods? Protocol: data/ml/experiments/m08_protocol.json.

Needs the LOCAL forecast archive made by m05_archive.py. Writes data/ml/experiments/m08_watch_signal.json.
Usage (from the Backend folder):  python scripts/forecasting/m08_watch_signal.py [--archive-db rokkha_p3_journey]
"""

import argparse
import json
from bisect import bisect_left
from collections import defaultdict
from datetime import date, timedelta

import numpy as np

from build_history import DATA, MongoClient, series
from app.modules.geospatial import river_links
from app.modules.outlook.service import LOCAL_RIVER_CLASSES

DAYS = 5
RULES = {
    "rain44": lambda s: s["peak"] >= 44,
    "rain89": lambda s: s["peak"] >= 89,
    "total100": lambda s: s["total"] >= 100,
    "total150": lambda s: s["total"] >= 150,
    "river25": lambda s: s["river"],
    "rain44_or_total100": lambda s: s["peak"] >= 44 or s["total"] >= 100,
    "rain44_and_river25": lambda s: s["peak"] >= 44 and s["river"],
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--uri", default="mongodb://127.0.0.1:27018")
    parser.add_argument("--archive-db", default="rokkha_p3_journey")
    parser.add_argument("--database", default="rokkha_local_run")
    args = parser.parse_args()
    client = MongoClient(args.uri)
    labels = json.loads((DATA / "labels" / "district_flood_observations.json").read_text())
    static = {r["pcode"]: r for r in json.loads((DATA / "ml" / "district_static.json").read_text())["districts"]}
    minimum, share = labels["label_rule"]["min_observed_share"], labels["label_rule"]["flooded_share_threshold"]
    passes = {d["pcode"]: [(date.fromisoformat(r[0]), r[2] >= share) for r in d["rows"] if r[1] >= minimum] for d in labels["districts"]}
    river = series(client[args.database], "river_discharge_daily", "discharge_m3s", "river.json")
    rain = series(client[args.database], "rain_daily", "precipitation_mm", "rain.json")
    forecast = {}
    for d in client[args.archive_db]["rain_forecast_archive"].find({}, {"district_pcode": 1, "valid_date": 1, "offset_days": 1, "values_mm": 1, "hourly_mm": 1, "values": 1}):
        values = d.get("values_mm") or d.get("hourly_mm") or d.get("values")
        if values and all(v is not None for v in values):
            forecast[d["district_pcode"], d["valid_date"].date(), d["offset_days"]] = sum(values)

    rows, rained = defaultdict(list), defaultdict(lambda: [0, 0])
    for p, r in static.items():
        if not r["labelled"]:
            continue
        seen = passes[p]
        link = river_links.link_for(p) or {}
        flows = river[r["river_site_id"]] if link.get("class") in LOCAL_RIVER_CLASSES else {}
        for year in (2024, 2025):
            day = date(year, 4, 2)
            while day <= date(year, 11, 22):
                ahead = [forecast.get((p, day + timedelta(days=i), i + 1)) for i in range(1, DAYS + 1)]
                k = bisect_left(seen, (day + timedelta(days=1),))
                nxt = seen[k] if k < len(seen) else None
                if None not in ahead and k and nxt and (nxt[0] - day).days <= 7 and not seen[k - 1][1]:
                    now, later = flows.get(day), [flows.get(day + timedelta(days=i)) for i in range(1, DAYS + 1)]
                    rises = bool(now) and None not in later and max(later) >= 1.25 * now
                    s = {"peak": max(ahead), "total": sum(ahead), "river": rises, "local": bool(flows), "month": day.month, "pcode": p, "flood": nxt[1]}
                    rows[year].append(s)
                    real = [rain[r["rain_site_id"]].get(day + timedelta(days=i)) for i in range(1, DAYS + 1)]
                    if s["peak"] >= 44 and None not in real:
                        rained[year][0] += 1
                        rained[year][1] += max(real) >= 44
                day += timedelta(days=1)

    def score(data, rule):
        on = np.array([bool(rule(s)) for s in data])
        y = np.array([s["flood"] for s in data])
        # The same district-days with the flag spread at the month's own rate: what the season alone would explain.
        month = np.array([s["month"] for s in data])
        by_month = sum(on[month == m].sum() * y[month == m].mean() for m in set(month))
        hit, off = int((on & y).sum()), y[~on].mean()
        precision = hit / max(1, on.sum())
        recall = hit / max(1, y.sum())
        return {"days": len(data), "new_flood_days": int(y.sum()), "flagged_days": int(on.sum()), "flagged_share": round(float(on.mean()), 4),
                "flood_after_flag": round(precision, 4), "flood_after_no_flag": round(float(off), 4),
                "lift": round(float(precision / off), 2) if off else None,
                "lift_over_season": round(float(hit / by_month), 2) if by_month else None,
                "recall": round(recall, 4), "f1": round(2 * precision * recall / max(1e-9, precision + recall), 4), "caught": hit}

    result = {"protocol": "m08_protocol.json",
              "rules": {name: {str(y): score(rows[y], rule) for y in (2024, 2025)} for name, rule in RULES.items()},
              "heavy_rain_forecast_came_true": {str(y): {"flagged": a, "real_44mm_day_in_era5": b} for y, (a, b) in rained.items()}}
    choose = {n: r["2024"] for n, r in result["rules"].items()}
    result["chosen_on_2024"] = {"watch": max(choose, key=lambda n: choose[n]["f1"]),
                                "stay_alert": max((n for n in choose if choose[n]["caught"] >= 10), key=lambda n: choose[n]["flood_after_flag"], default=None)}
    (DATA / "ml" / "experiments" / "m08_watch_signal.json").write_text(json.dumps(result, indent=1) + "\n")
    for n, r in result["rules"].items():
        for y in r:
            print(f"{n:20}{y}", {k: v for k, v in r[y].items() if k not in ("days",)})
    print(result["heavy_rain_forecast_came_true"], result["chosen_on_2024"], {y: len(v) for y, v in rows.items()})


if __name__ == "__main__":
    main()
