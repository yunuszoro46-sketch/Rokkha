"""
Zones (PATCH /ops/teams/{id} {"zone"}, GET /ops/zones/{pcode}/plan): a team with a zone works in that
district and nowhere else, whichever way it is sent.

Run from the Backend folder:  python -m pytest tests/test_ops_zones.py -v
"""

from datetime import datetime, timezone

import pytest

from app.modules.operations import assignments, coverage, demo_world, zone_rule
from app.modules.scenario import data as scenario_data
from tests.test_api_ops_accounts import OPS
from tests.test_api_rescue import database
from tests.test_ops_assignments import ASG, ready
from tests.test_ops_orders import demo_moderator

SYLHET, SUNAMGANJ = "BD6091", "BD6090"
ALPHA, BETA, GAMMA, DELTA = (f"demo-team:Rescue Team {n}" for n in ("Alpha", "Beta", "Gamma", "Delta"))


@pytest.fixture(autouse=True)
def tick_every_request(monkeypatch):
    monkeypatch.setattr(assignments, "TICK_EVERY_S", 0)


def put_in(client, headers, team_id, zone):
    return client.patch(f"{OPS}/teams/{team_id}", json={"zone": zone}, headers=headers)


def look(client, headers):
    return client.get(f"{OPS}/state", headers=headers).json()


def waiting(state, zone, inside=True):
    return [p for p in state["people"] if p["demo"] and p["status"] == "available" and p["area_pcode"]
            and p["area_pcode"].startswith(zone) == inside]


def test_zone_is_saved_shown_to_every_viewer_and_can_be_cleared(client):
    mod = demo_moderator(client)
    look(client, mod)

    assert put_in(client, mod, ALPHA, SYLHET.lower()).json()["zone"] == SYLHET
    assert next(t for t in look(client, demo_moderator(client))["teams"] if t["id"] == ALPHA)["zone"] == SYLHET

    # Another change leaves the zone alone; only an explicit null clears it.
    assert client.patch(f"{OPS}/teams/{ALPHA}", json={"size": 9}, headers=mod).json()["zone"] == SYLHET
    assert put_in(client, mod, ALPHA, None).json()["zone"] is None


def test_unknown_district_is_refused(client):
    mod = demo_moderator(client)
    look(client, mod)
    assert put_in(client, mod, ALPHA, "BD9999").status_code == 422


def test_a_simulated_team_waits_inside_its_zone_and_goes_home_when_taken_out(client):
    mod = demo_moderator(client)
    look(client, mod)
    home = database()["rescue_teams"].find_one({"_id": GAMMA})["base"]

    put_in(client, mod, GAMMA, SYLHET)
    demo_world._ensured_for = None  # a restart sets the bases up again: a zone must survive it
    team = next(t for t in look(client, mod)["teams"] if t["id"] == GAMMA)
    assert zone_rule.district_of(team["position"]["lng"], team["position"]["lat"]) == SYLHET

    assert put_in(client, mod, GAMMA, None).json()["base"] == home


def test_every_station_is_inside_its_district():
    for zone in scenario_data.centres():
        for name, *_ in demo_world.TEAM_NAMES:
            spot = demo_world.station(demo_world.ID_PREFIX + name, zone)
            if zone in {a["pcode"] for a in demo_world.OPERATING_AREAS}:
                assert zone_rule.district_of(spot["lng"], spot["lat"]) == zone, (zone, name)


def test_a_team_cannot_be_assigned_or_sent_outside_its_zone(client):
    mod = demo_moderator(client)
    look(client, mod)
    put_in(client, mod, ALPHA, SYLHET)
    picture = look(client, mod)
    outside, inside = waiting(picture, SYLHET, False)[0], waiting(picture, SYLHET)[0]

    refused = client.post(ASG, json={"team_id": ALPHA, "group_id": outside["id"]}, headers=mod)
    assert refused.status_code == 409 and "Sylhet" in refused.json()["detail"]["message"]

    for target in ({"kind": "demo_person", "ref": outside["id"]}, {"kind": "point", "lng": outside["lng"], "lat": outside["lat"]}):
        r = client.post(f"{OPS}/teams/{ALPHA}/order", json={"target": target}, headers=mod)
        assert r.status_code == 409 and r.json()["detail"]["reason"] == "outside_zone"

    assert client.post(ASG, json={"team_id": ALPHA, "group_id": inside["id"]}, headers=mod).status_code == 201


def test_recommendations_and_reassignment_keep_the_zone(client):
    mod = demo_moderator(client)
    look(client, mod)
    put_in(client, mod, ALPHA, SYLHET)
    outside = waiting(look(client, mod), SYLHET, False)[0]

    for path in ("recommendations", "intelligence"):
        body = client.get(f"{OPS}/{path}", params={"group_id": outside["id"]}, headers=mod).json()
        row = next(u for u in body["unavailable" if path == "recommendations" else "teams"] if u["team_id"] == ALPHA)
        assert "Sylhet" in (row.get("reason") or row.get("unavailable_reason"))

    made = client.post(ASG, json={"team_id": BETA, "group_id": outside["id"]}, headers=mod).json()
    r = client.post(f"{ASG}/{made['id']}/reassign", json={"team_id": ALPHA}, headers=mod)
    assert r.status_code == 409
    # The refusal comes before the old assignment is touched.
    assert client.get(f"{ASG}/{made['id']}", headers=mod).json()["status"] == "assigned"


def test_a_team_on_a_mission_elsewhere_cannot_change_zone_but_can_stay(client):
    mod = demo_moderator(client)
    group = waiting(look(client, mod), SYLHET)[0]
    made = client.post(ASG, json={"team_id": ALPHA, "group_id": group["id"]}, headers=mod).json()

    refused = put_in(client, mod, ALPHA, SUNAMGANJ)
    assert refused.status_code == 409 and refused.json()["detail"]["reason"] == "busy_elsewhere"
    assert put_in(client, mod, ALPHA, SYLHET).status_code == 200

    client.post(f"{ASG}/{made['id']}/cancel", json={"reason": "wrong_team"}, headers=mod)
    assert put_in(client, mod, ALPHA, SUNAMGANJ).status_code == 200


def test_plan_pairs_each_free_zone_team_once_most_urgent_first_and_assigns_nothing(client):
    mod = demo_moderator(client)
    look(client, mod)
    for team in (ALPHA, BETA, GAMMA, DELTA):
        assert put_in(client, mod, team, SYLHET).status_code == 200

    plan = client.get(f"{OPS}/zones/{SYLHET}/plan", headers=mod).json()
    assert plan["name"] == "Sylhet" and plan["teams"] == 4
    assert sorted(p["team_id"] for p in plan["pairs"]) == sorted((ALPHA, BETA, GAMMA, DELTA))
    assert len({p["group_id"] for p in plan["pairs"]}) == 4
    assert all(p["priority"] == "critical" for p in plan["pairs"])
    assert all(zone_rule.district_of(p["lng"], p["lat"]) == SYLHET and p["route_safety"] == "unverified" for p in plan["pairs"])
    assert look(client, mod)["assignments"] == []

    # The plan can be carried out as it is, and then has nobody left to send.
    for p in plan["pairs"]:
        assert client.post(ASG, json={"team_id": p["team_id"], "group_id": p["group_id"]}, headers=mod).status_code == 201
    assert client.get(f"{OPS}/zones/{SYLHET}/plan", headers=mod).json()["pairs"] == []


def test_zones_need_a_moderator_and_the_demo_one_never_touches_real_teams(client):
    admin, alpha, _, alpha_team, _, _, rid = ready(client)
    assert put_in(client, alpha, alpha_team["id"], SYLHET).status_code == 403
    assert client.get(f"{OPS}/zones/{SYLHET}/plan", headers=alpha).status_code == 403
    assert put_in(client, demo_moderator(client), alpha_team["id"], SYLHET).status_code == 403

    # A real team keeps its real base; the rule holds for a real request too.
    base = database()["rescue_teams"].find_one({"_id": alpha_team["id"]})["base"]
    here = next(p for p in look(client, admin)["people"] if p["id"] == rid)["area_pcode"][:6]
    other = SYLHET if here != SYLHET else SUNAMGANJ
    assert put_in(client, admin, alpha_team["id"], other).json()["base"] == base
    assert client.post(ASG, json={"team_id": alpha_team["id"], "group_id": rid}, headers=admin).status_code == 409
    # The demo moderator's plan never offers a real team.
    assert client.get(f"{OPS}/zones/{other}/plan", headers=demo_moderator(client)).json()["teams"] == 0


def test_suggestions_skip_a_team_that_works_in_another_zone():
    area = {"pcode": "BD609162", "name": "A", "district_pcode": SYLHET, "state": "red", "need": 9.0, "waiting": 9, "by_need": {"medical": 9},
            "teams_on_site": [], "teams_coming": [], "center": {"lng": 91.87, "lat": 24.9}, "demo": True}
    team = {"id": "t", "name": "T", "demo": True, "status": "available", "position": {"lng": 91.8, "lat": 24.9}, "capabilities": []}
    now = datetime.now(timezone.utc)

    assert coverage.suggest([area], [{**team, "zone": SUNAMGANJ}], now) == []
    assert coverage.suggest([area], [{**team, "zone": SYLHET}], now)[0]["team_id"] == "t"
    assert coverage.suggest([area], [team], now)[0]["team_id"] == "t"


def test_demo_starts_again_and_real_work_is_untouched(client):
    admin, alpha, _, alpha_team, _, _, rid = ready(client)
    real = client.post(ASG, json={"team_id": alpha_team["id"], "group_id": rid}, headers=admin).json()
    put_in(client, admin, alpha_team["id"], look(client, admin)["people"] and next(p for p in look(client, admin)["people"] if p["id"] == rid)["area_pcode"][:6])
    zone_before = database()["rescue_teams"].find_one({"_id": alpha_team["id"]})

    mod = demo_moderator(client)
    before = look(client, mod)
    put_in(client, mod, ALPHA, SYLHET)
    done, going = waiting(before, SYLHET)[:2]
    first = client.post(ASG, json={"team_id": ALPHA, "group_id": done["id"]}, headers=mod).json()
    database()["ops_assignments"].update_one({"_id": first["id"]}, {"$set": {"status": "rescued", "closed_at": datetime.now(timezone.utc)},
                                                                    "$unset": {"active_team": "", "active_group": ""}})
    assert client.post(ASG, json={"team_id": BETA, "group_id": going["id"]}, headers=mod).status_code == 201

    assert client.post(f"{OPS}/demo-world/reset", headers=alpha).status_code == 403
    assert client.post(f"{OPS}/demo-world/reset", headers=mod).json() == {"missions_closed": 2}

    after = look(client, mod)
    demo_teams = [t for t in after["teams"] if t["id"].startswith(demo_world.ID_PREFIX)]
    assert after["assignments"] == [] and all(t["zone"] is None and t["status"] == "available" and not t["assignment"] for t in demo_teams)
    assert {p["id"] for p in after["people"] if p["demo"] and p["status"] == "available"} == {p["id"] for p in before["people"] if p["demo"] and p["status"] == "available"}
    # A team can be sent straight away, to the same people as before.
    assert client.post(ASG, json={"team_id": ALPHA, "group_id": done["id"]}, headers=mod).status_code == 201

    assert database()["ops_assignments"].find_one({"_id": real["id"]})["status"] == "assigned"
    assert database()["rescue_teams"].find_one({"_id": alpha_team["id"]}) == zone_before
