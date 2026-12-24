"""
District outlook: rain for 16 days and river flow for 30, each source failing on its own. No network: the
Open-Meteo calls are replaced.

Run from the Backend folder:  python -m pytest tests/test_outlook.py -v
"""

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
