"""
Study m07: learn from every completed year, not 2016-2021 only. Rules: data/ml/experiments/m07_protocol.json.

Shared by the comparison (compare), the final model and the historical replay (scripts/forecasting/build_history.py).
"""

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import xgboost
from sklearn.isotonic import IsotonicRegression

BACKEND = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(BACKEND), str(BACKEND / "scripts")]

import train_flood_model as base  # noqa: E402
from app.modules.prediction.features import FEATURE_NAMES  # noqa: E402

PARAMS = {"objective": "binary:logistic", "eta": 0.05, "max_depth": 3, "min_child_weight": 1, "subsample": 0.8,
          "colsample_bytree": 0.8, "seed": 7, "nthread": 1}
ROUNDS = (50, 100, 160)


def matrix(X, names, y=None):
    return xgboost.DMatrix(X, label=y, feature_names=list(names))


def train(X, y, names, rounds):
    return xgboost.train(PARAMS, matrix(X, names, y), rounds)


def out_of_year(X, y, year, names, rounds):
    """Each year scored by a model that did not learn from it: honest scores for calibration and thresholds."""

    raw = np.zeros(len(y))
    for held in np.unique(year):
        out = year == held
        raw[out] = train(X[~out], y[~out], names, rounds).predict(matrix(X[out], names))
    return raw


def fit(X, y, year, names):
    """Model, calibration and thresholds from the given rows only."""

    best = None
    for rounds in ROUNDS:
        raw = out_of_year(X, y, year, names, rounds)
        score = np.mean([base.average_precision_score(y[year == v], raw[year == v]) for v in np.unique(year) if y[year == v].sum() >= 5])
        if best is None or score > best[0]:
            best = (score, rounds, raw)
    _, rounds, raw = best
    isotonic = IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds="clip").fit(raw, y)
    curve = {"method": "isotonic regression on leave-one-year-out predictions of the training years",
             "x": [0.0] + [float(v) for v in isotonic.X_thresholds_] + [1.0],
             "y": [float(isotonic.y_thresholds_[0])] + [float(v) for v in isotonic.y_thresholds_] + [float(isotonic.y_thresholds_[-1])]}
    calibrated = base.calibrate(raw, curve)
    thresholds = base.choose_thresholds(y, calibrated)
    thresholds["chosen_on"] = "leave-one-year-out predictions of the training years (calibrated probabilities)"
    return {"booster": train(X, y, names, rounds), "rounds": rounds, "calibration": curve, "thresholds": thresholds, "names": list(names),
            "oof": calibrated}


def predict(model, X):
    return base.calibrate(model["booster"].predict(matrix(X, model["names"])), model["calibration"])


def walk_forward(X, y, year, names, test_years):
    def one(test_year):
        past = year < test_year
        return fit(X[past], y[past], year[past], names)
    with ThreadPoolExecutor(6) as pool:
        return dict(zip(test_years, pool.map(one, test_years)))
