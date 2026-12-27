"""The live alert feed and the past-flood simulation. No network: every source is replaced.

Run from the Backend folder:  python -m pytest tests/test_live_alerts.py -v
"""

import asyncio
from datetime import date, datetime, timezone

import pytest

from app.modules.alerts import live
from app.modules.scenario import data, simulation

NOW = datetime(2026, 7, 20, 4, 0, tzinfo=timezone.utc)
WINTER = datetime(2026, 12, 26, 4, 0, tzinfo=timezone.utc)


def station(level, before=None, danger=10.0, status="current", day="2026-07-20", before_day="2026-07-19"):
    return {"station": "Test", "river": "Jamuna", "danger_level_m": danger, "reading_status": status,
            "observed": [{"date": before_day, "level_m": before}, {"date": day, "level_m": level}],
            "latest": None if level is None else {"date": day, "level_m": level},
            "below_danger_m": None if level is None else round(danger - level, 2)}


@pytest.mark.parametrize("gauge, kind", [
    (station(10.0), "above_danger"),
    (station(9.6, 9.5), "near_danger"),
    (station(8.4, 7.8), "rising_fast"),
    (station(9.6, 9.6), None),                          # close, but not rising
    (station(9.6), None),                               # close, but nobody knows whether it rises
    (station(5.0, 4.0), None),                          # fast, but far below the danger level
    (station(9.9, 9.0, before_day="2026-07-17"), None),  # the earlier reading is not from the day before
    (station(10.5, status="stale"), None),              # an old reading is never news
    (station(None, status="missing"), None),
])
def test_a_gauge_gives_a_notice_only_from_a_current_reading(gauge, kind):
    item = live.river_item(gauge)
    assert (item and item["kind"]) == kind
    if item:
        assert item["severity"] == ("danger" if kind == "above_danger" else "ready")


def prediction(pcode, level, chance):
    return {"pcode": pcode, "name": pcode, "alert_level": level, "probability": chance, "status": "predicted",
            "target_date": "2026-07-20", "issued_at": "2026-07-20T03:30:00+00:00"}


@pytest.fixture
def sources(monkeypatch):
    async def stored(day):
        return {"issued_at": "2026-07-20T03:30:00+00:00", "predictions": [
            prediction("BD1", "none", 0.05), prediction("BD2", "watch", 0.2), prediction("BD3", "alert", 0.7)]}

    async def events(day):
        return [{"pcode": "BD3", "change": "escalated", "at": "2026-07-20T03:30:05+00:00"}]

    async def levels(now):
        return {"status": "current", "table_date": "2026-07-20", "stations": [station(10.2), station(5.0, 4.9)]}

    async def country():
        base = {"name": "X", "wettest_day": "2026-07-22", "total_mm": 180.0, "from": "2026-07-20", "to": "2026-07-24", "river_rise": None}
        return {"status": "available", "stale": False, "generated_at": "2026-07-20T03:00:00+00:00", "counts": {},
                "districts": [{**base, "pcode": "BD4", "level": "stay_alert"}, {**base, "pcode": "BD5", "level": "watch"}]}

    monkeypatch.setattr(live, "stored_predictions", stored)
    monkeypatch.setattr(live.history, "for_day", events)
    monkeypatch.setattr(live.ffwc_live, "levels", levels)
    monkeypatch.setattr(live.outlook, "country_watch", country)
    return monkeypatch


def test_the_feed_lists_the_most_serious_first_with_stable_ids(sources):
    found = asyncio.run(live.feed(NOW))
    assert [i["severity"] for i in found["items"]] == ["danger", "danger", "ready", "watch"]
    assert {i["id"] for i in found["items"]} == {
        "model|BD3|alert|2026-07-20", "model|BD2|watch|2026-07-20", "river|Jamuna|Test|above_danger", "watch|BD4|stay_alert"}
    assert next(i for i in found["items"] if i.get("pcode") == "BD3")["raised"] is True
    assert found["official"] is False and {s["status"] for s in found["sources"]} == {"current"}
    # A rain notice never carries a flood chance.
    assert "probability" not in next(i for i in found["items"] if i["source"] == "watch")


def test_outside_the_tested_months_the_model_adds_nothing_and_says_why(sources):
    found = asyncio.run(live.feed(WINTER))
    assert not [i for i in found["items"] if i["source"] == "model"]
    assert next(s for s in found["sources"] if s["id"] == "model")["status"] == "out_of_season"


def test_one_failing_source_is_reported_and_does_not_hide_the_others(sources):
    async def broken(now):
        raise RuntimeError("down")

    sources.setattr(live.ffwc_live, "levels", broken)
    found = asyncio.run(live.feed(NOW))
    assert next(s for s in found["sources"] if s["id"] == "river")["status"] == "unavailable"
    assert {i["source"] for i in found["items"]} == {"model", "watch"}


@pytest.mark.parametrize("flood", [f["id"] for f in simulation.FLOODS])
def test_the_simulation_is_a_real_flood_with_every_level_on_every_day(client, flood):
    r = client.get("/api/v1/scenario/simulation", params={"flood": flood})
    assert r.status_code == 200
    week = r.json()
    assert week["simulated"] is True and week["mode"] == "replay" and len(week["days"]) == 8
    for day in week["days"]:
        assert day["date"][:4] == flood[:4]                       # the real date, never moved to today
        assert all(day["counts"][level] > 0 for level in ("low", "get_ready", "danger", "no_data")), day["date"]
        assert sum(day["counts"].values()) == 64
        assert day["comparison"]["districts_compared"] > 0
        # The flood map shows the same levels for this date.
    start = week["days"][2]
    same = client.get("/api/v1/scenario/day", params={"day": start["date"]}).json()
    assert same["counts"] == start["counts"]


def test_an_unknown_flood_is_not_replaced_by_another(client):
    assert client.get("/api/v1/scenario/simulation", params={"flood": "1999-01"}).status_code == 404


def test_any_past_date_can_be_played_and_is_only_called_a_flood_when_it_was_one(client):
    quiet = client.get("/api/v1/scenario/simulation", params={"flood": "2019-01-15"}).json()
    assert quiet["flood"]["named"] is False and quiet["flood"]["name"] == "15 January 2019"
    assert [d["date"] for d in quiet["days"]] == [f"2019-01-{n}" for n in range(13, 21)]
    flood = client.get("/api/v1/scenario/simulation", params={"flood": "2020-07-25"}).json()["flood"]
    assert flood["named"] is True and flood["name"] == "Monsoon flood, nationwide"
    for event in client.get("/api/v1/scenario/history").json()["events"]:   # every shortcut in the calendar opens
        assert simulation.find(event["day"])["name"] == event["name"]


def test_every_date_offered_has_a_full_week_and_no_other_is(client):
    open_days = simulation.dates()
    for day in open_days.values():
        week = client.get("/api/v1/scenario/simulation", params={"flood": day}).json()
        assert all(d["predictions"] for d in [week["before"], *week["days"]]), day
    for day in ("2016-01-31", "2030-01-01", "2019-02-30", "20190715"):
        assert client.get("/api/v1/scenario/simulation", params={"flood": day}).status_code == 404


def test_the_simulated_floods_are_real_dates():
    assert all(date.fromisoformat(f["day"]).isoformat().startswith(f["id"]) for f in simulation.FLOODS)
    assert len(data.supported()) == 56
