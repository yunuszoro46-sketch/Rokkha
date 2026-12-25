"""
What is new right now: one short list that open pages ask for every minute, so a new danger can pop up at once.

Three real sources, each with its own pace, stated in the answer:
  * model  the published alerts of today's model run (policy.py decides what may be published);
  * river  FFWC's measured river levels: at or above the danger level, close to it and rising, or rising fast;
  * watch  forecast rain of the next five days that reaches the "stay alert" rule (outlook/watch.py). Not a flood chance.

An item is never made from missing or old data: a source that is late, out of season or down says so and adds nothing.
The river rules below are Rokkha's own. They are not official FFWC warnings.
"""

import asyncio
import time
from datetime import date, datetime, timedelta, timezone

from app.modules.alerts import history, policy
from app.modules.day_calendar import dhaka_today
from app.modules.hydro import ffwc_live
from app.modules.outlook import service as outlook
from app.modules.prediction.service import stored_predictions

NEAR_DANGER_M = 0.5      # this close to the danger level, and rising
NEAR_MIN_RISE_M = 0.05   # a change smaller than this is not called rising
FAST_RISE_M = 0.5        # this much higher than the day before ...
FAST_RISE_WITHIN_M = 2.0  # ... and no further than this below the danger level
RANK = {"danger": 0, "ready": 1, "watch": 2}

SOURCE_TIMEOUT_SECONDS = 25
CACHE_SECONDS = 20
_cache: dict = {"at": None, "data": None}
_lock = asyncio.Lock()


def _source(name: str, status: str, updated_at=None, **more) -> dict:

    return {"id": name, "status": status, "updated_at": updated_at, **more}


async def _model(today: date, now: datetime) -> tuple[list[dict], dict]:

    if not policy.in_validated_season(today):
        return [], _source("model", "out_of_season", every="day")

    stored = await stored_predictions(today)
    if stored is None:
        return [], _source("model", "waiting", every="day")

    changed = {}
    for event in await history.for_day(today.isoformat()):
        changed[event["pcode"]] = event  # oldest first, so the newest change is kept

    items = []
    for p in stored["predictions"]:
        if p.get("alert_level") not in ("watch", "alert") or not policy.evaluate(p, now)["publishable"]:
            continue
        event = changed.get(p["pcode"])
        items.append({
            "id": f"model|{p['pcode']}|{p['alert_level']}|{today.isoformat()}",
            "source": "model", "kind": "model_alert", "severity": "danger" if p["alert_level"] == "alert" else "ready",
            "pcode": p["pcode"], "name": p["name"], "date": today.isoformat(), "probability": p["probability"],
            "since": event["at"] if event else p.get("issued_at"),
            "raised": bool(event and event["change"] in ("created", "escalated")),
        })

    return items, _source("model", "current", stored["issued_at"], every="day")


def river_item(station: dict) -> dict | None:
    """The notice one gauge gives, or None. Only a current reading counts; a rise needs a reading from the day before."""

    latest = station.get("latest")
    if not latest or station.get("reading_status") != "current":
        return None

    before = (date.fromisoformat(latest["date"]) - timedelta(days=1)).isoformat()
    earlier = next((o["level_m"] for o in station["observed"] if o["date"] == before and o["level_m"] is not None), None)
    rise = None if earlier is None else round(latest["level_m"] - earlier, 2)
    below = station["below_danger_m"]

    if below <= 0:
        kind, severity = "above_danger", "danger"
    elif rise is not None and rise >= FAST_RISE_M and below <= FAST_RISE_WITHIN_M:
        kind, severity = "rising_fast", "ready"
    elif rise is not None and rise >= NEAR_MIN_RISE_M and below <= NEAR_DANGER_M:
        kind, severity = "near_danger", "ready"
    else:
        return None

    return {
        "id": f"river|{station['river']}|{station['station']}|{kind}", "source": "river", "kind": kind, "severity": severity,
        "station": station["station"], "river": station["river"], "date": latest["date"], "level_m": latest["level_m"],
        "danger_level_m": station["danger_level_m"], "below_danger_m": below, "rise_1d_m": rise, "since": latest["date"],
    }


async def _river(now: datetime) -> tuple[list[dict], dict]:

    table = await ffwc_live.levels(now)
    items = [item for s in table["stations"] if (item := river_item(s))]

    return items, _source("river", table["status"], table.get("table_date"), every="day", checked_every_minutes=30,
                          stations_current=sum(s["reading_status"] == "current" for s in table["stations"]))


async def _watch() -> tuple[list[dict], dict]:

    found = await outlook.country_watch()
    if found["status"] != "available":
        return [], _source("watch", "unavailable", every="hour")

    items = [{
        "id": f"watch|{d['pcode']}|{d['level']}", "source": "watch", "kind": "heavy_rain_ahead", "severity": "watch",
        "pcode": d["pcode"], "name": d["name"], "date": d["wettest_day"], "total_mm": d["total_mm"],
        "from": d["from"], "to": d["to"], "river_rise": d["river_rise"], "since": found["generated_at"],
    } for d in found["districts"] if d["level"] == "stay_alert"]

    return items, _source("watch", "stale" if found["stale"] else "current", found["generated_at"], every="hour",
                          counts=found["counts"])


async def _safe(name: str, work) -> tuple[list[dict], dict]:
    """One failing source must not hide the others."""

    try:
        return await asyncio.wait_for(work, SOURCE_TIMEOUT_SECONDS)
    except Exception:  # noqa: BLE001 - reported to the reader as unavailable
        return [], _source(name, "unavailable")


async def _build(now: datetime) -> dict:

    parts = await asyncio.gather(_safe("model", _model(dhaka_today(now), now)), _safe("river", _river(now)), _safe("watch", _watch()))
    items = sorted((i for found, _ in parts for i in found),
                   key=lambda i: (RANK[i["severity"]], i["source"], -(i.get("probability") or 0), i["id"]))

    return {
        "checked_at": now.isoformat(),
        "count": len(items),
        "counts": {s: sum(i["severity"] == s for i in items) for s in RANK},
        "items": items,
        "sources": [source for _, source in parts],
        "official": False,
        "rules": {"near_danger_m": NEAR_DANGER_M, "fast_rise_m_per_day": FAST_RISE_M, "fast_rise_within_m": FAST_RISE_WITHIN_M},
    }


async def feed(now: datetime | None = None) -> dict:

    """The current list. Built at most once every few seconds however many pages ask."""

    async with _lock:
        if now is None and _cache["at"] is not None and time.monotonic() - _cache["at"] < CACHE_SECONDS:
            return _cache["data"]
        built = await _build(now or datetime.now(timezone.utc))
        if now is None:
            _cache.update(at=time.monotonic(), data=built)
        return built
