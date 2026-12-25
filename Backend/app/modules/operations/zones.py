"""
Zones: a moderator gives a team one district, and the team then works there and nowhere else.

The rule is kept here, on the server, so it holds for every screen: manual assignment, reassignment,
direct orders, recommendations, plans and suggestions all ask `zone_rule.refusal()` first. A team without a
zone may go anywhere, as before.
"""

from app.core.database import get_db
from app.modules.geospatial.service import district_by_pcode
from app.modules.operations import access, assignments, demo_world, recommend
from app.modules.operations.teams import view as teams_view
from app.modules.operations.zone_rule import district_of, zone_name
from app.modules.rescue.repository import now

PLAN_GROUPS = 40  # the most urgent waiting groups a plan looks at
PRIORITY = {"critical": 0, "urgent": 1, "standard": 2}


class ZoneError(Exception):

    def __init__(self, status_code: int, detail):
        self.status_code = status_code
        self.detail = detail


def _check(pcode: str) -> str:

    pcode = pcode.strip().upper()

    if district_by_pcode(pcode) is None:
        raise ZoneError(422, "There is no district with that code.")

    return pcode


async def _busy(team: dict) -> tuple[bool, str | None]:

    # Whether the team has a job now, and the district of that job.
    active = await get_db()[assignments.ASSIGNMENTS].find_one({"active_team": team["id"]})
    order = team.get("order") or {}
    place = active["group"] if active else (order.get("target") or {}) if order.get("leg") == "out" \
        and teams_view(team, now())["status"] in ("en_route", "on_site") else None

    if place is None:
        return False, None

    return True, district_of(place["lng"], place["lat"]) if place.get("lng") is not None else None


async def change(team: dict, pcode: str | None) -> dict:

    """The fields to store when a team gets a zone (or is taken out of one: None)."""

    if pcode is None:
        fields: dict = {"zone": None}
    else:
        pcode = _check(pcode)
        busy, busy_in = await _busy(team)

        if busy and busy_in != pcode:
            raise ZoneError(409, {"message": f"{team['name']} is on a mission in {zone_name(busy_in) or 'another area'}. "
                                             "Call it back or let it finish first.", "reason": "busy_elsewhere"})
        fields = {"zone": pcode}

    # A simulated team is stationed inside its zone, so its trips start and end there. A real team's
    # base is a real place: it never moves because of a zone.
    if demo_world.is_simulated(team["id"]):
        fields["base"] = demo_world.station(team["id"], pcode)

    return fields


async def plan(user: dict, pcode: str) -> dict:

    """
    Which free team of this zone should go to which waiting group: the most urgent groups first, and for
    them the best fit. Read-only: nothing is assigned until the moderator says so.
    """

    pcode = _check(pcode)
    picture, held, demo_only = await assignments._picture(), await assignments._held(), access.is_demo(user)
    teams = [t for t in picture["teams"] if t.get("zone") == pcode and (t.get("demo") or not demo_only)]
    free = [t for t in teams if assignments._free_reason(t, held) is None]
    groups = [g for g in picture["people"] if g["status"] == "available" and not g.get("assignment")
              and (g["demo"] or not demo_only) and district_of(g["lng"], g["lat"]) == pcode]
    groups.sort(key=lambda g: (PRIORITY.get(g.get("priority"), 3), -(g.get("waiting_min") or 0), g["id"]))

    pairs = []
    remaining = groups[:PLAN_GROUPS]

    while free and remaining:
        tier = PRIORITY.get(remaining[0].get("priority"), 3)
        best = None

        for group in (g for g in remaining if PRIORITY.get(g.get("priority"), 3) == tier):
            candidates = [{**t, "travel": recommend.straight_travel(t["position"], group)} for t in free
                          if bool(t.get("demo")) == bool(group["demo"])]
            ranked = recommend.rank(group, candidates, assignments._flood_level(picture, group))
            top = next((r for r in ranked if r["capability_match"] > 0), None)
            if top and (best is None or top["score"] > best[1]["score"]):
                best = (group, top)

        if best is None:  # no team fits this level of urgency: look at the next one
            remaining = [g for g in remaining if PRIORITY.get(g.get("priority"), 3) != tier]
            continue

        group, top = best
        team = next(t for t in free if t["id"] == top["team_id"])
        pairs.append({"team_id": team["id"], "team_name": team["name"], "color": team.get("color"), "group_id": group["id"],
                      "people": group.get("people", 1), "priority": group.get("priority"), "needs": group.get("needs", []),
                      "lng": group["lng"], "lat": group["lat"], "from": team["position"],
                      "score": top["score"], "distance_m": top["distance_m"], "eta_s": top["eta_s"],
                      "reasons": top["reasons"], "reasons_bn": top["reasons_bn"], "route_safety": "unverified"})
        free = [t for t in free if t["id"] != team["id"]]
        remaining = [g for g in remaining if g["id"] != group["id"]]

    return {"zone": pcode, "name": zone_name(pcode), "teams": len(teams), "waiting_groups": len(groups),
            "pairs": pairs, "idle_team_ids": [t["id"] for t in free]}
