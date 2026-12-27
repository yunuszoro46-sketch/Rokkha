"""
District outlook: rain for 16 days and river flow for 30, each source failing on its own. No network: the
Open-Meteo calls are replaced.

Run from the Backend folder:  python -m pytest tests/test_outlook.py -v
"""

import time
from datetime import date, timedelta

from app.modules.ingestion.sources import SourceError
from app.modules.outlook import service

API = "/api/v1/outlook/districts"
SUNAMGANJ = "BD6090"


def _days(n):
    start = date(2026, 12, 25)
    return [(start + timedelta(days=i)).isoformat() for i in range(n)]


def test_unknown_district_is_404(client):

    assert client.get(f"{API}/BD0000").status_code == 404


def test_rain_totals_heavy_days_and_a_failed_river_stay_separate(client, monkeypatch):

    service._cache.clear()
    rain = [0, 2, 50, 0, 0] + [0] * 10 + [100]

    async def fake_get(url, params):
        if "flood-api" in url:
            raise SourceError("river source down")
        return [{"daily": {"time": _days(16), "precipitation_sum": rain,
                           "precipitation_probability_max": [10] * 16}, "longitude": 91.4, "latitude": 25.0}]

    monkeypatch.setattr(service, "_get", fake_get)
    body = client.get(f"{API}/{SUNAMGANJ}").json()

    assert body["is_flood_probability"] is False
    assert body["rain"]["status"] == "available"
    assert body["rain"]["total_5d"] == 52 and body["rain"]["total_15d"] == 52
    assert body["rain"]["heavy_days_5d"] == [_days(3)[2]]
    assert body["signals"]["heavy_rain_next_5_days"] is True
    assert body["river"]["status"] == "unavailable"
    assert body["signals"]["river_known"] is False and body["signals"]["local_river_rising"] is False
    service._cache.clear()


def test_both_sources_down_is_not_cached_and_never_says_no_rain(client, monkeypatch):

    service._cache.clear()

    async def down(url, params):
        raise SourceError("down")

    monkeypatch.setattr(service, "_get", down)
    body = client.get(f"{API}/{SUNAMGANJ}").json()

    assert body["rain"]["status"] == "unavailable" and body["signals"]["rain_known"] is False
    assert body["signals"]["heavy_rain_next_5_days"] is False  # unknown, and the page checks rain_known first
    assert SUNAMGANJ not in service._cache


def test_missing_rain_fields_keep_day_alignment_and_do_not_invent_a_total(client, monkeypatch):
    service._cache.clear()

    async def fake_get(url, params):
        if "flood-api" in url:
            raise SourceError("river source down")
        return [{"daily": {
            "time": _days(3),
            "precipitation_sum": [1, None, 3],
            "precipitation_probability_max": [10],
        }, "longitude": 91.4, "latitude": 25.0}]

    monkeypatch.setattr(service, "_get", fake_get)
    body = client.get(f"{API}/{SUNAMGANJ}").json()

    assert len(body["rain"]["days"]) == 3
    assert body["rain"]["days"][1]["mm"] is None
    assert body["rain"]["days"][2]["chance"] is None
    assert body["rain"]["total_5d"] is None
    assert body["rain"]["total_15d"] is None
    service._cache.clear()


def _rain_days(*mm):
    return [{"date": d, "mm": v, "chance": None} for d, v in zip(_days(len(mm)), mm)]


def test_watch_signal_levels_and_missing_days():
    from app.modules.outlook.watch import signal

    assert signal(_rain_days(0, 10, 43.9, 0, 0), None)["level"] == "none"
    assert signal(_rain_days(0, 44, 0, 0, 0), None)["level"] == "watch"
    assert signal(_rain_days(20, 20, 20, 20, 20), None)["level"] == "watch"
    assert signal(_rain_days(30, 30, 30, 30, 30), None)["level"] == "stay_alert"
    # Day 6 is outside the window; a missing day is never dry, but heavy rain already forecast still counts.
    assert signal(_rain_days(0, 0, 0, 0, 0, 200), None)["level"] == "none"
    assert signal(_rain_days(0, None, 0, 0, 0), None)["level"] == "unknown"
    assert signal(_rain_days(0, None, 60, 0, 0), None)["level"] == "watch"
    assert signal(None, None)["level"] == "unknown" and signal([], None)["total_mm"] is None


def test_river_rise_is_a_fact_for_a_local_river_and_never_sets_the_level():
    from app.modules.outlook.watch import signal

    def river(local, *flow):
        return {"status": "available", "local": local, "site_name": "Surma",
                "days": [{"date": d, "forecast": True, "median": v, "flow": v} for d, v in zip(_days(len(flow)), flow)]}

    dry = _rain_days(0, 0, 0, 0, 0)
    rising = signal(dry, river(True, 100, 110, 150, 140, 130))
    assert rising["level"] == "none"
    assert rising["river_rise"] == {"date": _days(3)[2], "percent": 50, "site_name": "Surma"}
    assert signal(dry, river(False, 100, 200, 300, 300, 300))["river_rise"] is None
    assert signal(dry, river(True, 100, 110, 120, 120, 120))["river_rise"] is None


def test_country_watch_covers_every_district(client, monkeypatch):

    service._cache.clear(); service._country.clear(); service._failure.clear()
    calls = []

    async def fake_get(url, params):
        calls.append(url)
        n = len(params["latitude"].split(","))
        if "flood-api" in url:
            raise SourceError("river source down")
        return [{"daily": {"time": _days(16), "precipitation_sum": [i, 0, 50 if i == 3 else 0] + [0] * 13,
                           "precipitation_probability_max": [10] * 16}} for i in range(n)]

    monkeypatch.setattr(service, "_get", fake_get)
    body = client.get("/api/v1/outlook/watch").json()
    assert body["status"] == "available" and len(body["districts"]) == 64 and body["is_flood_probability"] is False
    assert body["counts"]["watch"] == sum(d["level"] == "watch" for d in body["districts"]) >= 1
    assert body["river_known"] is False
    assert client.get("/api/v1/outlook/watch").json() == body and len(calls) == 2  # cached
    service._cache.clear(); service._country.clear(); service._failure.clear()


def test_country_watch_failure_is_unavailable_or_marked_old_never_all_clear(client, monkeypatch):

    service._cache.clear(); service._country.clear(); service._failure.clear()

    async def down(url, params):
        raise SourceError("down")

    monkeypatch.setattr(service, "_get", down)
    body = client.get("/api/v1/outlook/watch").json()
    assert body["status"] == "unavailable" and body["districts"] == []

    import time
    service._country.update(at=time.time() - 2 * 3600, body={"status": "available", "stale": False, "districts": []})
    assert client.get("/api/v1/outlook/watch").json()["stale"] is True
    service._country.update(at=time.time() - 25 * 3600)
    assert client.get("/api/v1/outlook/watch").json()["status"] == "unavailable"
    service._cache.clear(); service._country.clear(); service._failure.clear()


def test_saved_answer_is_served_after_a_restart_without_waiting_for_the_source(client, monkeypatch):
    import pymongo

    from app.core.config import settings

    async def never(*args, **kwargs):
        raise AssertionError("a visitor must not wait for the source")

    monkeypatch.setattr(service, "_fetch_country", never)
    service._cache.clear(); service._country.clear(); service._failure.clear()
    database = pymongo.MongoClient(settings.MONGODB_URI)[settings.MONGODB_DATABASE]
    database[service.SAVED].replace_one({"_id": "latest"}, {
        "at": time.time() - 60, "body": {"status": "available", "stale": False, "districts": []},
        "outlooks": {"BD6090": {"rain": {"days": []}, "river": {"status": "unavailable"}}}}, upsert=True)
    assert client.get("/api/v1/outlook/watch").json()["status"] == "available"
    assert "BD6090" in service._cache
    service._cache.clear(); service._country.clear()


def test_a_failed_source_is_not_asked_again_at_once(client, monkeypatch):
    calls = []

    async def fail():
        calls.append(1)
        raise service.SourceError("HTTP 429")

    monkeypatch.setattr(service, "_fetch_country", fail)
    service._cache.clear(); service._country.clear(); service._failure.clear()
    for _ in range(3):
        assert client.get("/api/v1/outlook/watch").json()["status"] == "unavailable"
    assert len(calls) == 1
    service._failure.clear()
