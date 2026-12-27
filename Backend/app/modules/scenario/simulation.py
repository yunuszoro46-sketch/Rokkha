"""
The simulated scenario: a real past flood played again, day by day.

Nothing here is invented. Each day's levels are the model's results for that real date, worked out from the rain, river
and satellite data that existed before it (the same rows the flood map shows for that date), next to what the
satellites saw around it. It is called a simulation because it is not happening now. It is also not a forecast of the
week: every day was worked out on its own, one day ahead.
"""

from datetime import date, timedelta

from app.core.database import get_db
from app.modules.day_calendar import observed_collection
from app.modules.history import replay
from app.modules.scenario import data, levels

BEFORE, AFTER = 2, 5
RIVER_HISTORY_DAYS = 21
SHOWN = ("pcode", "name", "division", "status", "probability", "alert_level", "level")

# The day each replay starts from. Every one of its eight days has districts at every level on the map.
FLOODS = [
    {"id": "2020-07", "day": "2020-07-22", "name": "Monsoon flood, July 2020", "name_bn": "বর্ষার বন্যা, জুলাই ২০২০"},
    {"id": "2024-08", "day": "2024-08-22", "name": "Eastern flash flood, August 2024", "name_bn": "পূর্বাঞ্চলের আকস্মিক বন্যা, আগস্ট ২০২৪"},
    {"id": "2024-07", "day": "2024-07-04", "name": "Monsoon flood, July 2024", "name_bn": "বর্ষার বন্যা, জুলাই ২০২৪"},
    {"id": "2022-06", "day": "2022-06-19", "name": "Sylhet flood, June 2022", "name_bn": "সিলেটের বন্যা, জুন ২০২২"},
    {"id": "2017-08", "day": "2017-08-14", "name": "Northern flood, August 2017", "name_bn": "উত্তরাঞ্চলের বন্যা, আগস্ট ২০১৭"},
]

_MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
_MONTHS_BN = ("জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর")
_BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def dates() -> dict | None:

    """The first and last day a replay can start from: every day of its week, and the day before it, is on record."""

    first, last = replay.first_day(), replay.last_day()
    if not first or not last:
        return None
    return {"first": (date.fromisoformat(first) + timedelta(days=BEFORE + 1)).isoformat(),
            "last": (date.fromisoformat(last) - timedelta(days=AFTER)).isoformat()}


def find(flood_id: str) -> dict | None:

    """A named flood by its id, or any past date (2019-07-15) on record. `named` is false for a date in no known flood."""

    known = next((f for f in FLOODS if f["id"] == flood_id), None)
    if known:
        return {**known, "named": True}

    try:
        day = date.fromisoformat(flood_id)
    except ValueError:
        return None
    open_days = dates()
    if day.isoformat() != flood_id or not open_days or not open_days["first"] <= flood_id <= open_days["last"]:
        return None

    event = next((e for e in replay.events() if e["start"] <= flood_id <= e["end"]), None)
    return {
        "id": flood_id, "day": flood_id, "named": event is not None,
        "name": event["name"] if event else f"{day.day} {_MONTHS[day.month - 1]} {day.year}",
        "name_bn": event["name_bn"] if event else f"{day.day} {_MONTHS_BN[day.month - 1]} {day.year}".translate(_BN_DIGITS),
    }


async def _day(day: date, start: date) -> dict:

    from app.modules.scenario.service import _live_day  # the same answer the flood map gives for this date

    found = await _live_day(day, day + timedelta(days=1))
    observed = replay.observed_near(day)

    return {
        **found,
        "offset": (day - start).days,
        "comparison": replay.comparison(found["predictions"], observed),
        "predictions": [{k: row.get(k) for k in SHOWN} for row in found["predictions"]],
    }


async def _rivers(first: date, last: date) -> list[dict]:

    """Modelled daily river flow (GloFAS) of those real dates. Empty when this database has none."""

    from datetime import datetime

    sites = [s for s in data.sites() if s["kind"] == "river"]
    span = {"$gte": datetime(first.year, first.month, first.day), "$lte": datetime(last.year, last.month, last.day)}
    series: dict[str, list] = {}

    cursor = get_db()[observed_collection("river_history")].find(
        {"site_id": {"$in": [s["site_id"] for s in sites]}, "date": span, "is_forecast": False}).sort("date", 1)
    async for row in cursor:
        if row.get("discharge_m3s") is not None:
            series.setdefault(row["site_id"], []).append(
                {"date": row["date"].date().isoformat(), "value": row["discharge_m3s"], "forecast": False})

    return [{"site_id": s["site_id"], "name": s["name"], "river": s.get("river"), "district_pcode": s["district_pcode"],
             "lng": s["location"]["coordinates"][0], "lat": s["location"]["coordinates"][1], "series": series[s["site_id"]]}
            for s in sites if s["site_id"] in series]


async def week(flood_id: str | None = None) -> dict | None:

    """The eight days around one flood or past date, or None when it is unknown or not on record."""

    flood = find(flood_id or FLOODS[0]["id"])
    if flood is None:
        return None

    start = date.fromisoformat(flood["day"])
    days = [await _day(start + timedelta(days=o), start) for o in range(-BEFORE, AFTER + 1)]
    first, last = start - timedelta(days=BEFORE), start + timedelta(days=AFTER)
    information = replay.predictions(start)

    return {
        "mode": "replay",
        "simulated": True,
        "flood": flood,
        "floods": FLOODS,
        "today": start.isoformat(),
        "start": first.isoformat(),
        "end": last.isoformat(),
        "issued_at": None,
        "thresholds": data.thresholds(),
        "levels": levels.WORDS,
        "days": days,
        "before": await _day(first - timedelta(days=1), start),
        "rivers": await _rivers(first - timedelta(days=RIVER_HISTORY_DAYS), last),
        "model": information["model"] if information else None,
        "used_for_thresholds": information["used_for_thresholds"] if information else None,
        "basis": {
            "levels": "Rokkha flood model run on the real data of each date, one day ahead",
            "rain": "ERA5 reanalysis (Copernicus C3S)",
            "rivers": "GloFAS modelled river flow (Copernicus EMS)",
            "satellite": "Copernicus Global Flood Monitoring, Sentinel-1",
        },
    }
