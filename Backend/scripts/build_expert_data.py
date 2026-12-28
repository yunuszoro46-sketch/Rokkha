"""
The numbers behind the "Data for experts" page: Frontend/public/data/expert.json.

Everything is computed from files already in the project (the delivered model, the training table, the 2025 check table,
the past-day replays, the satellite labels and the experiment results). Nothing is trained, tuned or changed here.
The delivered model's trees are written out too, so the page can run the real model in the browser.

Offline script: needs requirements-dev.txt.    python -m scripts.build_expert_data      (from Backend/)
"""

import csv
import json
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import xgboost
from sklearn.metrics import average_precision_score, log_loss, precision_recall_curve, roc_auc_score, roc_curve

from app.modules.prediction.features import FEATURE_NAMES
from scripts.train_flood_model import calibrate, decisions, load_table, matrix, persistence_score

BACKEND = Path(__file__).resolve().parents[1]
DATA = BACKEND / "data"
OUT = BACKEND.parent / "Frontend" / "public" / "data" / "expert.json"
EXPERIMENTS = DATA / "ml" / "experiments"

SEASON_DISTRICTS = ["Sunamganj", "Sylhet", "Netrakona", "Jamalpur", "Kurigram", "Sirajganj", "Feni"]
SEASON_YEARS = [2020, 2022, 2024]
FLOODED = 0.10  # the label rule


def r(values, digits=4):
    return [None if v is None or (isinstance(v, float) and np.isnan(v)) else round(float(v), digits) for v in values]


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def trees():
    model = read(DATA / "models" / "flood_model.json")["learner"]
    out = []
    for t in model["gradient_booster"]["model"]["trees"]:
        # f: which input is tested, c: the cut-off (a leaf's vote when l = -1), l / r: next node, d: 1 = a missing value goes left
        out.append({"f": t["split_indices"], "c": r(t["split_conditions"], 8), "l": t["left_children"], "r": t["right_children"],
                    "d": [int(x) for x in t["default_left"]]})
    base = float(str(model["learner_model_param"]["base_score"]).strip("[]"))
    return base, out


def thin(x, y, extra=None, most=140):
    """Fewer points along a curve; the ends stay."""
    keep = np.unique(np.linspace(0, len(x) - 1, min(most, len(x))).astype(int))
    return [r(x[keep]), r(y[keep])] + ([r(extra[keep])] if extra is not None else [])


def curves(y, p):
    precision, recall, _ = precision_recall_curve(y, p)
    fpr, tpr, _ = roc_curve(y, p)
    return {"pr": thin(recall[::-1], precision[::-1]), "roc": thin(fpr, tpr),
            "pr_auc": round(float(average_precision_score(y, p)), 3), "roc_auc": round(float(roc_auc_score(y, p)), 3)}


def sweep(y, p):
    """Hits, misses and false alarms at every different chance the model can give (the calibration is a staircase)."""
    grid = sorted({round(float(v), 4) for v in np.quantile(p, np.linspace(0.8, 1, 400))} | {0.1818, 0.375})
    out = []
    for cut in grid:
        d = decisions(y, p >= cut)
        out.append([cut, d["floods_caught"], d["floods_missed"], d["false_alarms"]])
    return out


def histogram(y, p):
    edges = np.linspace(0, 1, 21)
    flood, _ = np.histogram(p[y == 1], edges)
    dry, _ = np.histogram(p[y == 0], edges)
    return {"edges": r(edges, 2), "flood": flood.tolist(), "dry": dry.tolist()}


def response(X, y, name):
    """How often it flooded among training days, split into ten equal groups by one input."""
    v = X[:, FEATURE_NAMES.index(name)]
    ok = ~np.isnan(v)
    cuts = np.unique(np.quantile(v[ok], np.linspace(0, 1, 11)))
    if name == "month":
        cuts = np.arange(3.5, 12.5)
    rows = []
    for i, (low, high) in enumerate(zip(cuts[:-1], cuts[1:])):
        inside = ok & (v >= low) & ((v < high) | ((i == len(cuts) - 2) & (v <= high)))
        if inside.sum():
            rows.append([round(float(low), 3), round(float(high), 3), int(inside.sum()), round(float(y[inside].mean()), 4)])
    return rows


def rank_correlation(X):
    """Spearman: the correlation of the ranks; rows with a gap in any input are left out."""
    full = X[~np.isnan(X).any(axis=1)]
    ranks = np.column_stack([np.unique(c, return_inverse=True)[1] for c in full.T]).astype(float)
    # Average rank for ties.
    for j, column in enumerate(full.T):
        order = np.argsort(column, kind="stable")
        position = np.empty(len(column))
        position[order] = np.arange(len(column))
        sums = np.bincount(ranks[:, j].astype(int), weights=position)
        ranks[:, j] = (sums / np.bincount(ranks[:, j].astype(int)))[ranks[:, j].astype(int)]
    return [r(row, 2) for row in np.corrcoef(ranks.T)]


def learning(booster, data):
    """How the model improves with every tree it adds (raw score, before calibration)."""
    out = {"train": [], "validation": [], "test": []}
    for n in range(1, booster.num_boosted_rounds() + 1):
        for part, rows in out.items():
            mask = data["split"] == part
            p = booster.predict(matrix(data["X"][mask], FEATURE_NAMES), iteration_range=(0, n))
            rows.append([round(float(log_loss(data["y"][mask], p)), 4), round(float(average_precision_score(data["y"][mask], p)), 3)])
    return out


def seasons():
    labels = read(DATA / "labels" / "district_flood_observations.json")
    static = {d["pcode"]: d for d in read(DATA / "ml" / "district_static.json")["districts"]}
    passes = {d["pcode"]: d for d in labels["districts"]}
    out = []
    for year in SEASON_YEARS:
        replay = read(DATA / "history" / f"replay_{year}.json")
        for name in SEASON_DISTRICTS:
            code = next(p for p, d in static.items() if d["name"] == name)
            i = replay["pcodes"].index(code)
            first, last = date(year, 4, 1), date(year, 11, 30)
            days = [first + timedelta(days=k) for k in range((last - first).days + 1)]
            chance, rain, river = [], [], []
            for day in days:
                row = replay["days"].get(day.isoformat())
                after = replay["days"].get((day + timedelta(days=1)).isoformat())
                chance.append(None if not row or row["chance"][i] is None else row["chance"][i] / replay["chance_scale"])
                # "Rain, last day" and river flow of day D+1 are the measurements of day D itself.
                rain.append(None if not after or after["rain_1d"][i] is None else after["rain_1d"][i] / replay["scale"]["rain_1d"])
                river.append(None if not after else after["river_flow"][i])
            seen = [[(date.fromisoformat(p[0]) - first).days, round(p[2], 4)] for p in passes[code]["rows"]
                    if p[1] >= 0.5 and first <= date.fromisoformat(p[0]) <= last]
            out.append({"district": name, "pcode": code, "year": year, "start": first.isoformat(), "river_km": round(static[code]["river_distance_km"]),
                        "learned": bool(replay["learned_from_this_year"]), "tuned": bool(replay["used_for_thresholds"]),
                        "chance": r(chance, 4), "rain": r(rain, 1), "river": r(river, 0), "passes": seen})
    return out


def examples(data, booster, curve):
    """Four real test days: the inputs exactly as the model saw them."""
    with open(DATA / "ml" / "training_table.csv", newline="") as handle:
        rows = list(csv.DictReader(handle))
    test = data["split"] == "test"
    p = calibrate(booster.predict(matrix(data["X"], FEATURE_NAMES)), curve)
    last = persistence_score(data["X"])
    wanted = {
        "caught": test & (data["y"] == 1) & (p >= 0.375) & (last < FLOODED),
        "missed": test & (data["y"] == 1) & (p < 0.05),
        "false_alarm": test & (data["y"] == 0) & (p >= 0.7),
        "dry": test & (data["y"] == 0) & (p < 0.002) & (data["month"] == 7),
    }
    out = []
    for kind, mask in wanted.items():
        index = np.flatnonzero(mask)
        # The clearest case: the most water seen by the satellite, or for the no-flood days the highest / lowest chance.
        shares = np.array([float(rows[i]["flooded_share"]) for i in index])
        best = index[np.argmax(shares if kind in ("caught", "missed") else p[index] if kind == "false_alarm" else -shares)]
        row = rows[best]
        out.append({"kind": kind, "district": row["name"], "date": row["date"], "flooded_share": round(float(row["flooded_share"]), 4),
                    "chance": round(float(p[best]), 4), "x": r(data["X"][best], 4)})
    return out


def experiments():
    lead = read(EXPERIMENTS / "m04_lead_time.json")["leads"]
    named = {"L candidate": "candidate", "D persistence": "persistence", "E climatology": "climatology", "C rain-only": "rain_only"}
    m03 = read(EXPERIMENTS / "m03_no_persistence.json")
    tried = read(EXPERIMENTS / "experiments.json")["candidates"]
    m07 = read(EXPERIMENTS / "m07_result.json")["final_2025_2026"]
    return {
        "candidates": [{"name": name, "test": c["test_2023_2024"]["pr_auc"], "check": c["check_2025"]["pr_auc"],
                        "test_watch": [c["test_2023_2024"]["at_watch"][k] for k in ("floods_caught", "floods_missed", "false_alarms")]}
                       for name, c in tried.items()],
        "lead": [{"days": int(days), **{period: {new: d["periods"][period]["models"][old]["pr_auc"] for old, new in named.items()}
                                        for period in ("test_2023_2024", "check_2025")}} for days, d in lead.items()],
        "without_satellite_sets": [{"name": k, "inputs": v["features"], "pr_auc": v["pr_auc_2020_2021"]}
                                   for k, v in m03["selection"]["feature_sets_2020_2021"].items()],
        "retrain": {"delivered": m07["delivered"], "refitted": m07["R0"], "difference_95ci": m07["pr_auc_difference_95ci"]},
        "value": read(DATA / "ml" / "decision_value.json"),
    }


def main():
    meta = read(DATA / "models" / "flood_model.meta.json")
    booster = xgboost.Booster(model_file=str(DATA / "models" / "flood_model.json"))
    data, check = load_table(DATA / "ml" / "training_table.csv"), load_table(DATA / "ml" / "check_table_2025.csv")
    curve = meta["calibration"]
    base, all_trees = trees()

    def chance(table):
        return calibrate(booster.predict(matrix(table["X"], FEATURE_NAMES)), curve)

    test = data["split"] == "test"
    train = data["split"] == "train"
    p_all, p_check = chance(data), chance(check)
    y_test, p_test = data["y"][test], p_all[test]

    # The published results must come out of this file too; otherwise stop.
    for y, p, published in ((y_test, p_test, meta["test_results"]["model"]), (check["y"], p_check, read(DATA / "models" / "check_2025.json")["model"])):
        assert abs(average_precision_score(y, p) - published["pr_auc"]) < 0.001
        assert decisions(y, p >= meta["alert_thresholds"]["alert"])["floods_caught"] == published["at_alert"]["floods_caught"]

    names = {}
    with open(DATA / "ml" / "training_table.csv", newline="") as handle:
        for row in csv.DictReader(handle):
            names[row["pcode"]] = (row["name"], row["division"])
    both_y, both_p = np.concatenate([y_test, check["y"]]), np.concatenate([p_test, p_check])
    both_code = np.concatenate([data["pcode"][test], check["pcode"]])
    districts = []
    for code, (name, division) in sorted(names.items()):
        mask = both_code == code
        d = decisions(both_y[mask], both_p[mask] >= meta["alert_thresholds"]["watch"])
        districts.append([code, name, division, int(mask.sum()), d["floods_caught"], d["floods_missed"], d["false_alarms"]])

    every_month, every_year = np.concatenate([data["month"], check["month"]]), np.concatenate([data["year"], check["year"]])
    every_y = np.concatenate([data["y"], check["y"]])
    result = {
        "model_version": meta["model_version"],
        "features": FEATURE_NAMES,
        "settings": {k: meta["settings"][k] for k in ("max_depth", "min_child_weight", "eta", "subsample", "colsample_bytree", "rounds")},
        "importance": meta["input_importance"],
        "calibration": {"x": r(curve["x"], 7), "y": r(curve["y"], 7)},
        "thresholds": {k: meta["alert_thresholds"][k] for k in ("watch", "alert")},
        "base": base,
        "trees": all_trees,
        "ranges": [[round(float(np.nanmin(c)), 3), round(float(np.nanmedian(c)), 3), round(float(np.nanmax(c)), 3)] for c in data["X"][train].T],
        "rows": {k: v for k, v in meta["rows"].items()} | {"check_2025": {"rows": len(check["y"]), "floods": int(check["y"].sum())}},
        "by_year": [[int(v), int((every_year == v).sum()), int(every_y[every_year == v].sum())] for v in np.unique(every_year)],
        "by_month": [[int(v), int((every_month == v).sum()), int(every_y[every_month == v].sum())] for v in np.unique(every_month)],
        "learning": learning(booster, data),
        "response": {name: response(data["X"][train], data["y"][train], name) for name in FEATURE_NAMES},
        "correlation": rank_correlation(data["X"][train]),
        "periods": {
            "test": {"model": curves(y_test, p_test), "persistence": curves(y_test, persistence_score(data["X"][test])),
                     "sweep": sweep(y_test, p_test), "histogram": histogram(y_test, p_test), "rows": len(y_test), "floods": int(y_test.sum()),
                     "reliability": meta["test_results"]["model"]["calibration_table"]},
            "check": {"model": curves(check["y"], p_check), "persistence": curves(check["y"], persistence_score(check["X"])),
                      "sweep": sweep(check["y"], p_check), "histogram": histogram(check["y"], p_check), "rows": len(check["y"]), "floods": int(check["y"].sum()),
                      "reliability": read(DATA / "models" / "check_2025.json")["reliability"]},
        },
        "baselines": {"test": {k: meta["test_results"][f"baseline_{k}"]["pr_auc"] for k in ("persistence", "climatology")},
                      "check": {k: read(DATA / "models" / "check_2025.json")[k]["pr_auc"] for k in ("persistence", "climatology")}},
        "onset": meta["test_results"]["onset_days"]["model"],
        "held_out_division": meta["test_results"]["held_out_division"],
        "districts": districts,
        "examples": examples(data, booster, curve),
        "seasons": seasons(),
        "experiments": experiments(),
    }
    OUT.write_text(json.dumps(result, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"{OUT.name}: {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
