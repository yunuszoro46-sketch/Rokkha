"""The next days for one district: forecast rain and the river-flow outlook, live from Open-Meteo, with the forecast
spread.

What this is and is not:
  * rain: a weather-model forecast (Open-Meteo best-match: ECMWF IFS, GFS and other national models), per day, for the
    district's rain point. "Chance of rain" is the model's precipitation probability. It is not a rain-gauge reading.
  * river: GloFAS v4 daily discharge forecast (Copernicus EMS) at the district's linked river site, with the ensemble
    spread (median, 25-75 % and min-max of the members). It is modelled flow, not a water-level gauge, and has no
    official danger level. It is not compared with past years (see comparison_note).
  * neither is a flood probability. The flood model is validated only for the day it is issued; these are inputs and
    outlooks, labelled as such.
A source that fails is reported as unavailable on its own; the other part is still returned. Nothing is filled with zero.
"""
from __future__ import annotations

import asyncio
import json
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from pymongo.errors import PyMongoError

from app.core.database import get_db
from app.modules.geospatial import river_links
from app.modules.ingestion.sources import FLOOD_API, SourceError, _get
from app.modules.day_calendar import dhaka_today, observed_collection, observed_timezone
from app.modules.outlook import watch
from app.modules.prediction.repository import get_static

FORECAST_API = "https://api.open-meteo.com/v1/forecast"
SITES_FILE = Path(__file__).resolve().parents[3] / "data" / "ingestion" / "sites.json"
CACHE_SECONDS = 3600
RAIN_DAYS = 16
RIVER_DAYS = 30
# Bangladesh Meteorological Department scale: heavy rain is 44-88 mm in 24 hours, very heavy 89 mm or more.
HEAVY_RAIN_MM = 44.0
VERY_HEAVY_RAIN_MM = 89.0
LOCAL_RIVER_CLASSES = ("verified_local", "verified_catchment")

RAIN_SOURCE = "Open-Meteo weather forecast (best-match of ECMWF IFS, GFS and other models), CC BY 4.0"
RIVER_SOURCE = "GloFAS v4 (Copernicus Emergency Management Service) via Open-Meteo Flood API, CC BY 4.0"

# A country-wide answer older than CACHE_SECONDS may still be shown, marked old and with its time, for this long
# while a newer one is fetched. It is kept in MongoDB, so it survives a restart of the server.
STALE_SECONDS = 24 * 3600
# After a failed fetch the source is left alone for this long (Open-Meteo rate-limits shared hosting addresses).
RETRY_SECONDS = 15 * 60
SAVED = "outlook_country_saved"

_cache: dict[str, tuple[float, dict]] = {}
_country: dict = {}
_failure: dict = {}
_background: set = set()
_country_lock = asyncio.Lock()


class UnknownDistrict(LookupError):
    pass


def _sites() -> dict:
    return {s["site_id"]: s for s in json.loads(SITES_FILE.read_text(encoding="utf-8"))["sites"]}


def _num(v):
    return None if v is None else float(v)


def _at(values, index):
    """Read one API array element without truncating or shifting a day when a field is absent."""
    return values[index] if isinstance(values, list) and index < len(values) else None


async def _rain(point: list[float]) -> dict:
    try:
        body = (await _rain_bodies([point]))[0]
    except SourceError as error:
        return {"status": "unavailable", "reason": str(error)[:200], "source": RAIN_SOURCE}
    return _read_rain(point, body)


async def _rain_bodies(points: list[list[float]]) -> list[dict]:
    bodies = await _get(FORECAST_API, {
        "latitude": ",".join(f"{lat:.5f}" for _, lat in points), "longitude": ",".join(f"{lon:.5f}" for lon, _ in points),
        "daily": "precipitation_sum,precipitation_probability_max",
        "forecast_days": RAIN_DAYS, "timezone": "Asia/Dhaka",
    })
    if len(bodies) != len(points):
        raise SourceError("the rain source answered for a different number of places than asked")
    return bodies


def _read_rain(point: list[float], body: dict) -> dict:
    lon, lat = point
    d = body.get("daily", {})
    days = []
    for i, t in enumerate(d.get("time", [])):
        days.append({
            "date": t,
            "mm": _num(_at(d.get("precipitation_sum"), i)),
            "chance": _num(_at(d.get("precipitation_probability_max"), i)),
        })
    # A total is shown only when every day in the requested window has a value; partial totals are not presented as complete.
    total = lambda n: round(sum(x["mm"] for x in days[:n]), 1) if len(days) >= n and all(x["mm"] is not None for x in days[:n]) else None
    return {
        "status": "available", "source": RAIN_SOURCE, "kind": "forecast", "unit": "mm/day",
        "point": {"lon": lon, "lat": lat, "grid": [body.get("longitude"), body.get("latitude")]},
        "days": days,
        "total_5d": total(5), "total_15d": total(15),
        "missing_days": sum(x["mm"] is None for x in days),
        "heavy_days_5d": [x["date"] for x in days[:5] if (x["mm"] or 0) >= HEAVY_RAIN_MM],
        "heavy_days_15d": [x["date"] for x in days[:15] if (x["mm"] or 0) >= HEAVY_RAIN_MM],
        "very_heavy_days_15d": [x["date"] for x in days[:15] if (x["mm"] or 0) >= VERY_HEAVY_RAIN_MM],
        "heavy_rain_rule": f"heavy = {HEAVY_RAIN_MM:g} mm or more in a day (BMD scale)",
    }


async def _river(pcode: str, sites: dict) -> dict:
    link = river_links.link_for(pcode)
    if not link or not link.get("site_id") or link["site_id"] not in sites:
        return {"status": "unavailable", "reason": "no river site is linked to this district", "source": RIVER_SOURCE}
    try:
        body = (await _river_bodies([link["site_id"]], sites))[0]
    except SourceError as error:
        return {"status": "unavailable", "reason": str(error)[:200], "source": RIVER_SOURCE, "site_name": link.get("site_name")}
    return _read_river(link, body)


async def _river_point(site_id: str, sites: dict) -> list[float]:
    # Query the same GloFAS cell the stored history uses, so the outlook and the stored record describe one place.
    doc = await get_db()[observed_collection("river_history")].find_one({"site_id": site_id, "grid_location": {"$exists": True}}, {"grid_location": 1})
    return doc["grid_location"]["coordinates"] if doc else sites[site_id]["location"]["coordinates"]


async def _river_bodies(site_ids: list[str], sites: dict) -> list[dict]:
    points = await asyncio.gather(*(_river_point(site_id, sites) for site_id in site_ids))
    bodies = await _get(FLOOD_API, {
        "latitude": ",".join(f"{lat:.5f}" for _, lat in points), "longitude": ",".join(f"{lon:.5f}" for lon, _ in points),
        "daily": "river_discharge,river_discharge_median,river_discharge_p25,river_discharge_p75,river_discharge_min,river_discharge_max",
        "forecast_days": RIVER_DAYS, "past_days": 14, "timezone": observed_timezone(),
    })
    if len(bodies) != len(points):
        raise SourceError("the river source answered for a different number of places than asked")
    return bodies


def _read_river(link: dict, body: dict) -> dict:
    d = body.get("daily", {})
    today = dhaka_today().isoformat()
    keys = ("river_discharge", "river_discharge_median", "river_discharge_p25", "river_discharge_p75", "river_discharge_min", "river_discharge_max")
    days = []
    for i, t in enumerate(d.get("time", [])):
        v = {k: _num(_at(d.get(k), i)) for k in keys}
        days.append({"date": t, "forecast": t >= today, "flow": v["river_discharge"], "median": v["river_discharge_median"],
                     "p25": v["river_discharge_p25"], "p75": v["river_discharge_p75"], "min": v["river_discharge_min"], "max": v["river_discharge_max"]})
    ahead = [x for x in days if x["forecast"] and (x["median"] if x["median"] is not None else x["flow"]) is not None]
    mid = lambda x: x["median"] if x["median"] is not None else x["flow"]
    peak = max(ahead, key=mid) if ahead else None
    first, last = (mid(ahead[0]), mid(ahead[-1])) if ahead else (None, None)
    return {
        "status": "available", "source": RIVER_SOURCE, "kind": "modelled_forecast", "unit": "m3/s",
        "site_id": link["site_id"], "site_name": link.get("site_name"), "link_class": link.get("class"),
        "distance_km": link.get("distance_km"), "local": link.get("class") in LOCAL_RIVER_CLASSES,
        "days": days,
        "peak": {"date": peak["date"], "median": round(mid(peak), 1)} if peak else None,
        "trend": None if first is None or not first else ("rising" if last > first * 1.1 else "falling" if last < first * 0.9 else "steady"),
        # Do not compare with historical years: forecast-model changes can make them incomparable.
        # Only the trend and the forecast spread are given.
        "compared_with_usual": None,
        "comparison_note": "Not compared with past years: forecast-model changes can make recent flows incomparable with earlier years.",
        "comparison_note_bn": "আগের বছরের সঙ্গে তুলনা করা হয় না: পূর্বাভাস মডেলের পরিবর্তনের কারণে সাম্প্রতিক প্রবাহ আগের বছরের সঙ্গে তুলনীয় নয়।",
    }


async def district_outlook(pcode: str) -> dict:
    static = get_static().get(pcode)
    if static is None:
        raise UnknownDistrict(pcode)
    hit = _cache.get(pcode)
    if hit and time.time() - hit[0] < CACHE_SECONDS:
        return hit[1]
    sites = _sites()
    rain_site = sites.get(static["rain_site_id"])
    rain = await _rain(rain_site["location"]["coordinates"]) if rain_site else {"status": "unavailable", "reason": "no rain point", "source": RAIN_SOURCE}
    river = await _river(pcode, sites)
    result = _compose(pcode, static, rain, river)
    if rain.get("status") == "available" or river.get("status") == "available":
        _cache[pcode] = (time.time(), result)
    return result


def _compose(pcode: str, static: dict, rain: dict, river: dict) -> dict:
    signals = {
        "heavy_rain_next_5_days": bool(rain.get("heavy_days_5d")),
        "heavy_rain_next_15_days": bool(rain.get("heavy_days_15d")),
        "local_river_rising": bool(river.get("local") and river.get("trend") == "rising"),
        "rain_known": rain.get("status") == "available",
        "river_known": river.get("status") == "available",
    }
    return {
        "district": {"pcode": pcode, "name": static["name"], "division": static["division"]},
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "rain": rain, "river": river, "signals": signals,
        "watch": {**watch.signal(rain.get("days"), river), "rule": watch.RULE},
        "is_flood_probability": False,
        "limitations": [
            "These are weather and river forecasts, not a flood probability. Rokkha's flood model is validated for the day it is issued only.",
            "Rain is for one point per district; local downpours can be missed.",
            "River flow is modelled (GloFAS), not a gauge reading, and has no official danger level.",
        ],
        "attribution": ["Weather data by Open-Meteo.com (CC BY 4.0).", "GloFAS: Copernicus Emergency Management Service."],
    }


async def country_watch() -> dict:
    """The 5-day watch signal of all 64 districts, from one rain request and one river request.

    The same answers fill the district cache, so the map and a district's page describe the same forecast.
    A visitor waits for the sources only when there is no usable saved answer.
    """
    async with _country_lock:
        if not _country or time.time() - _country["at"] >= CACHE_SECONDS:
            await _load_saved()  # refreshed from outside: scripts/refresh_outlook.py
        age = time.time() - _country["at"] if _country else None
        if age is not None and age < CACHE_SECONDS:
            return _country["body"]
        resting = bool(_failure) and time.time() - _failure["at"] < RETRY_SECONDS
        if age is not None and age < STALE_SECONDS:
            if not resting and not _background:
                task = asyncio.create_task(refresh_country())
                _background.add(task)  # asyncio keeps only a weak reference to a task
                task.add_done_callback(_background.discard)
            return {**_country["body"], "stale": True}
        if not resting:
            await refresh_country()
        if _country and time.time() - _country["at"] < CACHE_SECONDS:
            return _country["body"]
        return {"status": "unavailable", "reason": _failure.get("reason"), "stale": False, "generated_at": None, "districts": [],
                "rule": watch.RULE, "is_flood_probability": False}


async def refresh_country() -> bool:
    """Ask the sources now and keep the answer. False (and the reason noted) when the rain source fails."""
    try:
        body, outlooks = await _fetch_country()
    except SourceError as error:
        _failure.update(at=time.time(), reason=str(error)[:200])
        return False
    _failure.clear()
    _country.update(at=time.time(), body=body)
    try:
        await get_db()[SAVED].replace_one({"_id": "latest"}, {"at": _country["at"], "body": body, "outlooks": outlooks}, upsert=True)
    except (RuntimeError, PyMongoError):
        pass  # no database: the in-memory copy still works
    return True


async def _load_saved() -> None:
    try:
        saved = await get_db()[SAVED].find_one({"_id": "latest"})
    except (RuntimeError, PyMongoError):
        return
    if not saved or (_country and saved["at"] <= _country["at"]):
        return
    _country.update(at=saved["at"], body=saved["body"])
    for pcode, outlook in saved["outlooks"].items():
        _cache[pcode] = (saved["at"], outlook)


async def _fetch_country() -> tuple[dict, dict]:
    sites, static = _sites(), get_static()
    pcodes = sorted(static)
    points = [sites[static[p]["rain_site_id"]]["location"]["coordinates"] for p in pcodes]
    links = {p: river_links.link_for(p) or {} for p in pcodes}
    river_sites = sorted({link["site_id"] for link in links.values() if link.get("site_id") in sites})

    async def rivers() -> dict:
        try:
            return dict(zip(river_sites, await _river_bodies(river_sites, sites)))
        except SourceError:
            return {}  # the signal's level comes from rain alone; a missing river is reported as missing

    bodies, flows = await asyncio.gather(_rain_bodies(points), rivers())
    rows, outlooks, now = [], {}, time.time()
    for p, point, body in zip(pcodes, points, bodies):
        link = links[p]
        river = (_read_river(link, flows[link["site_id"]]) if link.get("site_id") in flows
                 else {"status": "unavailable", "reason": "the river source did not answer or no river site is linked", "source": RIVER_SOURCE})
        outlook = _compose(p, static[p], _read_rain(point, body), river)
        # A district page keeps its own river retry when the shared river request failed.
        if river["status"] == "available":
            _cache[p] = (now, outlook)
        outlooks[p] = outlook
        rows.append({**outlook["district"], **{k: v for k, v in outlook["watch"].items() if k != "rule"}})
    body = {
        "status": "available", "stale": False, "generated_at": datetime.now(timezone.utc).isoformat(),
        "is_flood_probability": False, "rule": watch.RULE, "river_known": bool(flows),
        "counts": {level: sum(r["level"] == level for r in rows) for level in ("stay_alert", "watch", "none", "unknown")},
        "source": RAIN_SOURCE, "river_source": RIVER_SOURCE, "districts": rows,
    }
    return body, outlooks
