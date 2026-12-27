"""Rain and rivers for the animated map: GET /api/v1/outlook/water-map."""
from datetime import date, datetime, timedelta

import pytest

from app.modules.outlook import service, water_map
from app.modules.prediction.repository import get_static

URL = "/api/v1/outlook/water-map"


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(water_map, "_replays", {})
    monkeypatch.setattr(water_map, "_archive", {})


def test_direction_over_three_days():
    flow = {"2020-07-01": 100.0, "2020-07-04": 111.0, "2020-07-07": 105.0, "2020-07-10": 80.0}
    assert water_map.trend(flow, "2020-07-04") == {"trend": "rising", "change_pct": 11}
    assert water_map.trend(flow, "2020-07-07")["trend"] == "steady"
    assert water_map.trend(flow, "2020-07-10")["trend"] == "falling"
    assert water_map.trend(flow, "2020-07-05")["trend"] is None  # a missing day is not "steady"


def test_live_uses_the_watch_answers_and_leaves_gaps_empty(client, monkeypatch):
    today = date(2026, 7, 10)
    dates = [(today + timedelta(days=n)).isoformat() for n in range(-3, 6)]
    river = {"status": "available", "site_id": "surma-sunamganj",
             "days": [{"date": d, "median": 100.0 + 20 * i, "flow": None} for i, d in enumerate(dates)]}
    rain = {"days": [{"date": d, "mm": None if d == "2026-07-11" else 12.34} for d in dates[3:]]}

    async def watch():
        return {"status": "available", "stale": False, "generated_at": "now"}

    monkeypatch.setattr(service, "country_watch", watch)
    monkeypatch.setattr(water_map, "dhaka_today", lambda: today)
    monkeypatch.setattr(service, "_cache", {"BD6090": (0, {"rain": rain, "river": river})})
    body = client.get(URL).json()
    assert body["mode"] == "live" and len(body["days"]) == 6 and body["days"][0] == "2026-07-10"
    assert body["rain"]["2026-07-10"] == {"BD6090": 12.3} and body["rain"]["2026-07-11"] == {}
    site = body["rivers"][0]
    assert site["days"]["2026-07-10"]["trend"] == "rising"
    assert site["days"]["2026-07-10"]["fuller_than_pct"] is None  # live flow is not compared with the archive


def test_when_the_weather_source_is_down_nothing_is_drawn_as_dry(client, monkeypatch):
    async def watch():
        return {"status": "unavailable", "stale": False, "generated_at": None}

    monkeypatch.setattr(service, "country_watch", watch)
    body = client.get(URL).json()
    assert body["status"] == "unavailable" and not any(body["rain"].values()) and body["rivers"] == []


def test_a_past_flood_uses_the_stored_record(client):
    import pymongo

    from app.core.config import settings

    db = pymongo.MongoClient(settings.MONGODB_URI)[settings.MONGODB_DATABASE]
    site = get_static()["BD6090"]["rain_site_id"]
    db.rain_daily.delete_many({"_id": {"$in": ["a", "b"]}})
    db.river_discharge_daily.delete_many({"_id": {"$regex": "^r[0-9]+$"}})
    db.rain_daily.insert_many([
        {"_id": "a", "site_id": site, "date": datetime(2020, 7, 22), "precipitation_mm": 65.04, "missing": False},
        {"_id": "b", "site_id": site, "date": datetime(2020, 7, 23), "precipitation_mm": None, "missing": True}])
    db.river_discharge_daily.insert_many([
        {"_id": f"r{n}", "site_id": "surma-sunamganj", "date": datetime(2020, 7, 17) + timedelta(days=n), "discharge_m3s": 100.0 + 10 * n, "is_forecast": False}
        for n in range(11)])
    try:
        body = client.get(URL, params={"flood": "2020-07"}).json()
    finally:
        db.rain_daily.delete_many({"_id": {"$in": ["a", "b"]}})
        db.river_discharge_daily.delete_many({"_id": {"$regex": "^r[0-9]+$"}})
    assert body["mode"] == "replay" and body["flood"]["id"] == "2020-07" and len(body["days"]) == 8
    assert body["rain"]["2020-07-22"] == {"BD6090": 65.0} and body["rain"]["2020-07-23"] == {}
    day = body["rivers"][0]["days"]["2020-07-22"]
    assert day["trend"] == "rising" and day["fuller_than_pct"] is None  # too short an archive to say what is usual


def test_an_unknown_flood_is_not_found(client):
    assert client.get(URL, params={"flood": "1999-01"}).status_code == 404


def test_any_past_date_on_record_can_be_opened(client):
    open_days = client.get(URL, params={"flood": "2020-07"}).json()["dates"]
    for day in ("2019-07-15", open_days["first"], open_days["last"]):
        body = client.get(URL, params={"flood": day}).json()
        assert body["today"] == day == body["days"][2] and len(body["days"]) == 8


def test_a_date_with_no_full_week_on_record_is_not_found(client):
    open_days = client.get(URL, params={"flood": "2020-07"}).json()["dates"]
    outside = [(date.fromisoformat(open_days["first"]) - timedelta(days=1)).isoformat(),
               (date.fromisoformat(open_days["last"]) + timedelta(days=1)).isoformat()]
    for day in [*outside, "2019-02-30", "20190715", "2019-W29-1", "soon"]:
        assert client.get(URL, params={"flood": day}).status_code == 404, day


def test_only_the_latest_replays_are_kept(monkeypatch):
    import asyncio

    class Rows:
        def __init__(self, rows): self.rows = rows
        async def __aiter__(self):
            for r in self.rows: yield r

    class Table:
        def find(self, query, *_):
            if "missing" in query:
                return Rows([{"site_id": query["site_id"]["$in"][0], "date": query["date"]["$gte"], "precipitation_mm": 5.0}])
            return Rows([])

    monkeypatch.setattr(water_map, "get_db", lambda: {water_map.observed_collection(k): Table() for k in ("rain_history", "river_history")})
    first = date(2019, 7, 1)
    for n in range(water_map.MAX_REPLAYS + 3):
        assert asyncio.run(water_map.replay((first + timedelta(days=n)).isoformat()))["status"] == "available"
    assert len(water_map._replays) == water_map.MAX_REPLAYS and "2019-07-01" not in water_map._replays
