"""
The 5-day watch signal: does the forecast rain of the next 5 days reach a level that came before new floods in our test?

It is a weather and river notice, never a flood probability and never one of the flood levels (Low risk / Get ready /
Danger). Rules and their test on the archived forecasts of 2024 and 2025: data/ml/experiments/m08_*.json.
River rise is reported as a fact but does not raise the level: alone it said little in the 2024 test.
"""

DAYS = 5
HEAVY_DAY_MM = 44.0    # BMD heavy rain, one day
WATCH_TOTAL_MM = 100.0
ALERT_TOTAL_MM = 150.0
RIVER_RISE = 0.25

RULE = {
    "days": DAYS,
    "stay_alert": f"at least {ALERT_TOTAL_MM:g} mm of rain forecast in {DAYS} days",
    "watch": f"a day with at least {HEAVY_DAY_MM:g} mm, or at least {WATCH_TOTAL_MM:g} mm in {DAYS} days",
}


def signal(rain_days: list[dict] | None, river: dict | None) -> dict:
    """The signal of one district. A missing day is never counted as dry: without it "none" becomes "unknown"."""

    days = (rain_days or [])[:DAYS]
    known = [d for d in days if d.get("mm") is not None]
    complete = len(known) == DAYS
    total = sum(d["mm"] for d in known)
    heavy = [d for d in known if d["mm"] >= HEAVY_DAY_MM]

    if total >= ALERT_TOTAL_MM:
        level = "stay_alert"
    elif heavy or total >= WATCH_TOTAL_MM:
        level = "watch"
    else:
        level = "none" if complete else "unknown"

    return {
        "level": level,
        "total_mm": round(total, 1) if known else None,
        "complete": complete,
        "heavy_days": [{"date": d["date"], "mm": round(d["mm"], 1)} for d in heavy],
        "wettest_day": max(known, key=lambda d: d["mm"])["date"] if known and total > 0 else None,
        "from": days[0]["date"] if days else None,
        "to": days[-1]["date"] if days else None,
        "river_rise": _river_rise(river),
    }


def _river_rise(river: dict | None) -> dict | None:
    """The rise of a verified local river's modelled flow over the next days, or None (no local river, no data, no rise)."""

    if not river or river.get("status") != "available" or not river.get("local"):
        return None
    ahead = [(d["date"], d["median"] if d["median"] is not None else d["flow"]) for d in river["days"] if d["forecast"]][:DAYS]
    if len(ahead) < 2 or not ahead[0][1] or any(v is None for _, v in ahead):
        return None
    day, top = max(ahead, key=lambda a: a[1])
    rise = top / ahead[0][1] - 1
    return {"date": day, "percent": round(rise * 100), "site_name": river.get("site_name")} if rise >= RIVER_RISE else None
