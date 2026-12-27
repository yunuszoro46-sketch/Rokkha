"""
Rain and rivers for the animated map, day by day: the days ahead from today, or a real past flood played again.

Live rain and river flow are the same answers as the 5-day watch (service.py), so the map and a district's page never
disagree. A past flood uses the stored record: ERA5 rain and GloFAS modelled flow of those dates.

A river is described by its direction over three days. How full it is compared with other days is given only for a past
flood: the live river model changed in December 2026, so live flow is not comparable with the archive yet.
A missing value stays missing. It is never drawn as dry or as steady.
"""

from bisect import bisect_left
from datetime import date, datetime, timedelta

from app.core.database import get_db
from app.modules.day_calendar import dhaka_today, observed_collection
from app.modules.outlook import service
from app.modules.prediction.repository import get_static
from app.modules.scenario.simulation import AFTER, BEFORE, FLOODS, dates, find

LIVE_DAYS = 6           # today and the five days after it
TREND_DAYS = 3
TREND_CHANGE = 0.10     # less than this over three days is called steady
ARCHIVE_LAST_YEAR = 2025

MAX_REPLAYS = 12        # any past date can be opened, so only the latest few answers are kept

_replays: dict[str, dict] = {}
_archive: dict[str, list[float]] = {}


def _iso(day: date, days: int) -> str:

    return (day + timedelta(days=days)).isoformat()


def trend(flow: dict[str, float], day: str) -> dict:
    """The river's direction on one day, from the flow three days before it. Unknown when either value is missing."""

    now, before = flow.get(day), flow.get(_iso(date.fromisoformat(day), -TREND_DAYS))
    if now is None or not before:
        return {"trend": None, "change_pct": None}
    change = now / before - 1
    return {"trend": "rising" if change >= TREND_CHANGE else "falling" if change <= -TREND_CHANGE else "steady",
            "change_pct": round(change * 100)}


def _site(site: dict, flow: dict[str, float], days: list[str], archive: list[float] | None = None) -> dict:

    lng, lat = site["location"]["coordinates"]
    return {
        "site_id": site["site_id"], "name": site["name"], "river": site.get("river"), "district_pcode": site["district_pcode"],
        "lng": lng, "lat": lat,
        "days": {d: {**trend(flow, d), "flow_m3s": round(flow[d]) if flow.get(d) is not None else None,
                     # Share of all stored days with less water than this one: 90 = fuller than on 90 of 100 days.
                     "fuller_than_pct": round(100 * bisect_left(archive, flow[d]) / len(archive))
                     if archive and flow.get(d) is not None else None}
                 for d in days},
    }


async def live() -> dict:

    found = await service.country_watch()
    sites, static, today = service._sites(), get_static(), dhaka_today()
    days = [_iso(today, n) for n in range(LIVE_DAYS)]
    rain: dict[str, dict] = {d: {} for d in days}
    flows: dict[str, dict] = {}

    for pcode in static:
        hit = service._cache.get(pcode)
        if found["status"] != "available" or not hit:
            continue
        for day in hit[1]["rain"].get("days", []):
            if day["date"] in rain and day["mm"] is not None:
                rain[day["date"]][pcode] = round(day["mm"], 1)
        river = hit[1]["river"]
        if river.get("status") == "available" and river["site_id"] not in flows:
            flows[river["site_id"]] = {d["date"]: v for d in river["days"]
                                       if (v := d["median"] if d["median"] is not None else d["flow"]) is not None}

    return {
        "mode": "live", "flood": None, "floods": FLOODS, "dates": dates(), "today": today.isoformat(),
        "status": found["status"], "stale": found["stale"], "updated_at": found["generated_at"],
        "days": days, "rain": rain,
        "rivers": [_site(sites[s], flow, days) for s, flow in sorted(flows.items())],
        "sources": {"rain": service.RAIN_SOURCE, "rivers": service.RIVER_SOURCE},
        "rules": {"trend_days": TREND_DAYS, "trend_change_pct": round(TREND_CHANGE * 100)},
    }


async def _archive_flow(site_id: str) -> list[float]:
    """All stored daily flows of one site, sorted, up to the last complete year of the same river model."""

    if site_id not in _archive:
        cursor = get_db()[observed_collection("river_history")].find(
            {"site_id": site_id, "is_forecast": False, "date": {"$lt": datetime(ARCHIVE_LAST_YEAR + 1, 1, 1)}}, {"_id": 0, "discharge_m3s": 1})
        values = sorted([r["discharge_m3s"] async for r in cursor if r.get("discharge_m3s") is not None])
        if len(values) < 1000:
            return []  # too short to say what is usual
        _archive[site_id] = values
    return _archive[site_id]


async def replay(flood_id: str) -> dict | None:
    """The same shape for a real past flood or date, or None when it is unknown or not on record."""

    if flood_id in _replays:
        return _replays[flood_id]
    flood = find(flood_id)
    if flood is None:
        return None

    start, sites = date.fromisoformat(flood["day"]), service._sites()
    days = [_iso(start, n) for n in range(-BEFORE, AFTER + 1)]
    at = lambda iso: datetime.fromisoformat(iso)
    db = get_db()

    districts: dict[str, list[str]] = {}
    for pcode, row in get_static().items():
        districts.setdefault(row["rain_site_id"], []).append(pcode)
    rain: dict[str, dict] = {d: {} for d in days}
    async for r in db[observed_collection("rain_history")].find(
            {"site_id": {"$in": list(districts)}, "date": {"$gte": at(days[0]), "$lte": at(days[-1])}, "missing": False}):
        for pcode in districts[r["site_id"]]:
            if r.get("precipitation_mm") is not None:
                rain[r["date"].date().isoformat()][pcode] = round(r["precipitation_mm"], 1)

    river_sites = [s for s in sites.values() if s["kind"] == "river"]
    flows: dict[str, dict] = {}
    async for r in db[observed_collection("river_history")].find(
            {"site_id": {"$in": [s["site_id"] for s in river_sites]}, "is_forecast": False,
             "date": {"$gte": at(_iso(start, -BEFORE - TREND_DAYS)), "$lte": at(days[-1])}}):
        if r.get("discharge_m3s") is not None:
            flows.setdefault(r["site_id"], {})[r["date"].date().isoformat()] = r["discharge_m3s"]

    known = any(rain.values()) or bool(flows)
    result = {
        "mode": "replay", "flood": flood, "floods": FLOODS, "dates": dates(), "today": flood["day"],
        "status": "available" if known else "unavailable", "stale": False, "updated_at": None,
        "days": days, "rain": rain,
        "rivers": [_site(s, flows[s["site_id"]], days, await _archive_flow(s["site_id"])) for s in river_sites if s["site_id"] in flows],
        "sources": {"rain": "ERA5 reanalysis (ECMWF, Copernicus C3S) via Open-Meteo", "rivers": "GloFAS modelled river flow (Copernicus EMS) via Open-Meteo"},
        "rules": {"trend_days": TREND_DAYS, "trend_change_pct": round(TREND_CHANGE * 100)},
    }
    if known:
        while len(_replays) >= MAX_REPLAYS:
            _replays.pop(next(iter(_replays)))
        _replays[flood_id] = result
    return result
