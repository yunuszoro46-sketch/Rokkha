"""
Past days on the map: what the model would have said, next to what the satellites saw.

The replay files are written offline by scripts/forecasting/build_history.py. A replayed day was never issued as a
forecast or an alert, and every answer says so (`replay`: true, no issue time). A stored forecast always wins.
"""

import json
import math
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

from app.modules.geospatial.repository import get_satellite_observations, satellite_observations_version
from app.modules.prediction.repository import get_static, load_model

FOLDER = Path(__file__).resolve().parents[3] / "data" / "history"

# How far from the chosen day a satellite pass may be and still describe it. Sentinel-1 returns every 6 to 12 days.
OBSERVED_WINDOW_DAYS = 6


@lru_cache(maxsize=3)
def _year(year: int) -> dict | None:

    path = FOLDER / f"replay_{year}.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


@lru_cache(maxsize=1)
def _passes(version: tuple) -> dict[str, list]:

    data = get_satellite_observations()
    minimum = data["label_rule"]["min_observed_share"]
    return {d["pcode"]: [(date.fromisoformat(r[0]), r[2], r[1]) for r in d["rows"] if r[1] >= minimum] for d in data["districts"]}


def observed_near(day: date) -> dict[str, dict]:
    """Per district, the labelled satellite pass closest to the day (a tie goes to the later pass)."""

    threshold = get_satellite_observations()["label_rule"]["flooded_share_threshold"]
    window = timedelta(days=OBSERVED_WINDOW_DAYS)
    out = {}

    for pcode, passes in _passes(satellite_observations_version()).items():
        near = [(abs((d - day).days), -d.toordinal(), d, share, seen_share) for d, share, seen_share in passes if abs(d - day) <= window]
        if near:
            _, _, seen, share, seen_share = min(near)
            out[pcode] = {"date": seen.isoformat(), "days_from_chosen": (seen - day).days,
                          "flooded_share": share, "observed_share": seen_share, "flooded": share >= threshold}
    return out


def predictions(day: date) -> dict | None:
    """The replayed district rows of one day, shaped like stored predictions, or None when the day has no replay."""

    year = _year(day.year)
    row = (year or {}).get("days", {}).get(day.isoformat())
    model = load_model()

    if not row or model is None or year["model_version"] != model["meta"]["model_version"]:
        return None  # a replay made for another model must not be shown as this one's

    thresholds = model["meta"]["alert_thresholds"]
    position = {p: i for i, p in enumerate(year["pcodes"])}
    rows = []

    for pcode, info in sorted(get_static().items()):

        i = position.get(pcode)
        chance = None if i is None or row["chance"][i] is None else row["chance"][i] / year["chance_scale"]
        level, features, quality = None, None, None

        if chance is not None:
            level = "alert" if chance >= thresholds["alert"] else "watch" if chance >= thresholds["watch"] else "none"
            features = {name: None if row[name][i] is None else row[name][i] / scale for name, scale in year["scale"].items()}
            flow = row["river_flow"][i]
            features["river_log_discharge"] = math.log10(flow) if flow else None
            # A replay is only made when every rain day up to the day before is there.
            yesterday = (day - timedelta(days=1)).isoformat()
            quality = {"rain": {"last_day": yesterday, "days_filled_from_gfs": 0},
                       "river": {"last_day": yesterday if flow else None, "days_behind": 0 if flow else None}, "notes": []}

        rows.append({
            "pcode": pcode, "name": info["name"], "division": info["division"], "target_date": day.isoformat(),
            "status": "unsupported" if i is None else "predicted" if chance is not None else "inputs_missing",
            "probability": chance, "alert_level": level, "features": features,
            "reason": None, "recent_rain_days": 0, "input_quality": quality,
            "data_through": (day - timedelta(days=1)).isoformat(),
            "model_version": year["model_version"], "issued_at": None, "replay": True,
        })

    return {"predictions": rows, "alert_thresholds": thresholds, "model": year["model"],
            "used_for_thresholds": year["used_for_thresholds"]}


def comparison(rows: list[dict], observed: dict[str, dict]) -> dict:
    """How the day's flags compare with the satellite passes near it. Only districts with both are counted."""

    both = [(r["alert_level"] in ("watch", "alert"), observed[r["pcode"]]["flooded"])
            for r in rows if r.get("alert_level") and r["pcode"] in observed]
    return {
        "window_days": OBSERVED_WINDOW_DAYS,
        "districts_compared": len(both),
        "observed_flooded": sum(seen for _, seen in both),
        "caught": sum(flag and seen for flag, seen in both),
        "missed": sum(seen and not flag for flag, seen in both),
        "false_alarms": sum(flag and not seen for flag, seen in both),
    }


# Past flood periods to open from the calendar. UNOSAT analysed the first ten; the 2025 and 2026 ones are the
# days with the most flooded districts in Rokkha's own satellite record. The day to open is found from that record.
PERIODS = [
    ("2016-06-30", "2016-07-24", "Monsoon flood, central and eastern", "বর্ষার বন্যা, মধ্য ও পূর্বাঞ্চল"),
    ("2017-08-12", "2017-08-22", "Monsoon flood, north and centre", "বর্ষার বন্যা, উত্তর ও মধ্যাঞ্চল"),
    ("2018-06-15", "2018-06-15", "Flash flood, Sylhet Division", "আকস্মিক বন্যা, সিলেট বিভাগ"),
    ("2020-05-25", "2020-05-31", "Cyclone Amphan", "ঘূর্ণিঝড় আম্পান"),
    ("2020-06-20", "2020-08-15", "Monsoon flood, nationwide", "বর্ষার বন্যা, দেশব্যাপী"),
    ("2021-07-27", "2021-08-10", "Flood, Chattogram Division", "বন্যা, চট্টগ্রাম বিভাগ"),
    ("2022-05-25", "2022-06-21", "Flood, Sylhet and the north-east", "বন্যা, সিলেট ও উত্তর-পূর্বাঞ্চল"),
    ("2024-05-26", "2024-06-05", "Cyclone Remal", "ঘূর্ণিঝড় রিমাল"),
    ("2024-06-19", "2024-07-23", "Monsoon flood, Sylhet then nationwide", "বর্ষার বন্যা, সিলেট ও দেশব্যাপী"),
    ("2024-08-18", "2024-09-04", "Flash flood, eastern Bangladesh", "আকস্মিক বন্যা, পূর্বাঞ্চল"),
    ("2025-07-25", "2025-08-10", "Monsoon high water 2025", "২০২৫ সালের বর্ষার বন্যার পানি"),
    ("2026-07-10", "2026-07-20", "Monsoon high water 2026", "২০২৬ সালের বর্ষার বন্যার পানি"),
]


def first_day() -> str | None:

    years = sorted(FOLDER.glob("replay_*.json"))
    return min(_year(int(years[0].stem[-4:]))["days"]) if years else None


def last_day() -> str | None:

    years = sorted(FOLDER.glob("replay_*.json"))
    return max(_year(int(years[-1].stem[-4:]))["days"]) if years else None


def events() -> list[dict]:

    return _events(satellite_observations_version())


@lru_cache(maxsize=1)
def _events(version: tuple) -> list[dict]:

    threshold = get_satellite_observations()["label_rule"]["flooded_share_threshold"]
    out = []

    for start, end, name, name_bn in PERIODS:
        flooded: dict[str, int] = {}
        for passes in _passes(version).values():
            for day, share, _ in passes:
                if start <= day.isoformat() <= end and share >= threshold:
                    flooded[day.isoformat()] = flooded.get(day.isoformat(), 0) + 1
        # Most flooded districts first, the earlier day on a tie; the start when satellites saw none.
        day = min(flooded, key=lambda d: (-flooded[d], d)) if flooded else start
        out.append({"start": start, "end": end, "name": name, "name_bn": name_bn, "day": day, "districts_flooded": flooded.get(day, 0)})
    return out
