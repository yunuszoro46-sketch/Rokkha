"""Past days: a replay is offered, is marked as one, uses nothing dated later, and never becomes an alert."""

import os
from datetime import date

import pytest

from app.modules.history import replay

# The stored replay belongs to the delivered model; another model must not be shown with it.
pytestmark = pytest.mark.skipif(os.environ.get("OBSERVED_DATA_VERSION") == "dhaka", reason="the replay was made with the delivered (UTC-day) model")

FLOOD_DAY = "2024-08-21"


def test_past_day_is_replayed_and_compared_with_satellites(client):
    body = client.get("/api/v1/scenario/day", params={"day": FLOOD_DAY}).json()

    assert body["replay"] is True
    assert body["date"] == FLOOD_DAY
    assert body["alerts"] == []
    assert all(p["replay"] and p["issued_at"] is None for p in body["predictions"])
    assert sum(body["counts"].values()) == 64
    assert body["counts"]["danger"] + body["counts"]["get_ready"] > 0
    assert body["observed"]["BD2030"]["flooded"] is True  # Feni, August 2024

    c = body["comparison"]
    assert c["caught"] + c["missed"] == c["observed_flooded"] > 0
    assert all(abs(o["days_from_chosen"]) <= c["window_days"] for o in body["observed"].values())


def test_evidence_says_a_past_day_is_a_replay_not_an_issued_alert(client):
    body = client.get("/api/v1/evidence/districts/BD2030", params={"target_date": FLOOD_DAY}).json()

    assert body["forecast"]["status"] == "available"
    assert body["forecast"]["replay"] is True
    assert body["forecast"]["issued_at"] is None
    assert body["alert"]["status"] == "none"
    assert body["alert"]["alert_id"] is None


def test_today_and_later_are_never_replayed(client):
    today = client.get("/api/v1/scenario").json()["today"]
    assert client.get("/api/v1/scenario/day", params={"day": today}).json()["replay"] is False


def test_a_replay_for_another_model_is_not_shown(monkeypatch):
    monkeypatch.setattr(replay, "load_model", lambda: {"meta": {"model_version": "another", "alert_thresholds": {"watch": 0.1, "alert": 0.2}}})
    assert replay.predictions(date.fromisoformat(FLOOD_DAY)) is None


def test_no_year_was_learned_from_by_the_model_that_replays_it():
    for path in replay.FOLDER.glob("replay_*.json"):
        assert replay._year(int(path.stem[-4:]))["learned_from_this_year"] is False


def test_past_floods_open_on_the_day_most_districts_were_flooded(client):
    body = client.get("/api/v1/scenario/history").json()
    august = next(e for e in body["events"] if e["start"] == "2024-08-18")
    assert august["day"] == FLOOD_DAY and august["districts_flooded"] == 8
    assert body["first_day"] <= "2016-04-01"


def test_past_days_are_real_even_while_the_week_is_simulated(client, monkeypatch):
    from app.core.config import settings
    monkeypatch.setattr(settings, "SCENARIO_LIVE", False)
    week = client.get("/api/v1/scenario").json()
    assert week["simulated"] is True
    body = client.get("/api/v1/scenario/day", params={"day": FLOOD_DAY}).json()
    assert body["simulated"] is False and body["replay"] is True and body["comparison"]["observed_flooded"] == 8
    assert client.get("/api/v1/scenario/day", params={"day": week["today"]}).json()["simulated"] is True
