"""
Which team should go to a group of people in need: a ranked, explained list (pure scoring, no I/O).

Only facts the system holds are used: the team's recorded capabilities, size and equipment, its live
status and position, the group's needs, size and vulnerable people, and the flood level of the area.
Nothing missing is filled in: an unknown team size is reported as unknown, and no route is ever
called safe (Rokkha has no road-closure feed), so every route is "unverified".

Score (0-100) = (40 capability fit + 35 travel time + 15 capacity + 10 care for vulnerable people) x reach.
Reach is 1 while the team can arrive within the group's time limit (critical 60 min, urgent 120, standard 180)
and falls to 0.4 at three times that limit, so a fully equipped team hours away never outranks a close one
for people who cannot wait.
"""

from math import exp

from app.modules.operations import geo
from app.modules.operations.demo_world import DETOUR, SPEED_MS

WEIGHTS = {"capability": 40, "travel": 35, "capacity": 15, "care": 10}
# Planning rule for one trip: one rescuer looks after about three people (stated in every capacity line).
PEOPLE_PER_RESCUER = 3
# Travel score halves at about 25 minutes.
TRAVEL_SCALE_MIN = 36
MAX_RESULTS = 5
DANGER_LEVELS = ("danger",)
LIMIT_MIN = {"critical": 60, "urgent": 120, "standard": 180}
MIN_REACH = 0.4


def _need_rules(group: dict, flood_level: str | None) -> list[dict]:

    """What the group needs from a team: each rule lists the capabilities that meet it fully or in part."""

    needs = set(group.get("needs") or [])
    vulnerable = set(group.get("vulnerable") or [])
    deep = bool(group.get("water_rising")) or (flood_level or "") in DANGER_LEVELS
    rules = []

    if needs & {"evacuation", "house_danger"}:
        # Rising or deep water: a boat is what gets people out; without it an evacuation team can still try.
        full, part = (["boat"], ["evacuation", "swimming"]) if deep else (["boat", "evacuation"], ["swimming"])
        rules.append({"key": "evacuation", "weight": 3 if deep else 2, "full": full, "part": part})

    if "medical" in needs or group.get("serious_injury") or "pregnant" in vulnerable:
        rules.append({"key": "medical", "weight": 3 if group.get("serious_injury") else 2,
                      "full": ["medical"], "part": ["first_aid"]})

    if "food_water" in needs:
        rules.append({"key": "food_water", "weight": 1, "full": ["food_water"], "part": []})

    return rules or [{"key": "other", "weight": 1, "full": [], "part": [], "any": True}]


NEED_EN = {"evacuation": "getting people out", "medical": "medical care", "food_water": "food and water", "other": "general help"}
CAP_SHORT = {"boat": "boat", "evacuation": "evacuation team", "swimming": "swimmers", "medical": "medical staff",
             "first_aid": "first aid", "food_water": "food and water supplies"}
CAP_EN = {"boat": "a boat", "evacuation": "evacuation training", "swimming": "swimmers", "medical": "medical staff",
          "first_aid": "first aid", "food_water": "food and water supplies"}


def _capability(team: dict, rules: list[dict]) -> tuple[float, list[str], list[str]]:

    caps = set(team.get("capabilities") or [])
    total = sum(r["weight"] for r in rules)
    got, reasons, warnings = 0.0, [], []

    for rule in rules:
        if rule.get("any"):
            got += rule["weight"]
            continue
        full = [c for c in rule["full"] if c in caps]
        part = [c for c in rule["part"] if c in caps]
        if full:
            got += rule["weight"]
            reasons.append(f"Has {CAP_EN[full[0]]} for {NEED_EN[rule['key']]}")
        elif part:
            got += rule["weight"] * 0.5
            reasons.append(f"Has {CAP_EN[part[0]]} (partial match for {NEED_EN[rule['key']]})")
            warnings.append(f"No {CAP_SHORT[rule['full'][0]]} recorded for {NEED_EN[rule['key']]}")
        else:
            warnings.append(f"Cannot provide {NEED_EN[rule['key']]}: no matching capability recorded")

    return (got / total if total else 1.0), reasons, warnings


def _capacity(team: dict, people: int) -> tuple[float, str | None, str | None]:

    size = team.get("size")

    if not size:
        return 0.5, None, "Team size not recorded: capacity unknown"

    can_take = size * PEOPLE_PER_RESCUER
    if can_take >= people:
        return 1.0, f"{size} rescuers for {people} {'person' if people == 1 else 'people'}", None

    trips = -(-people // can_take)
    return can_take / people, None, f"{people} people is large for {size} rescuers: about {trips} trips or a support team"


def _care(team: dict, group: dict) -> tuple[float, str | None, str | None]:

    vulnerable = [v for v in (group.get("vulnerable") or []) if v in ("children", "elderly", "disability", "pregnant")]

    if not vulnerable:
        return 1.0, None, None

    caps = set(team.get("capabilities") or [])
    who = ", ".join(v.replace("disability", "a disabled person") for v in vulnerable)
    if caps & {"medical", "first_aid"}:
        return 1.0, f"Medical or first-aid skills for {who}", None

    return 0.3, None, f"Group includes {who}; team has no medical or first-aid skills recorded"


def straight_travel(start: dict, end: dict) -> dict:

    """Straight line with the usual allowance for bends: what is used when no road distance is available."""

    distance = geo.haversine_m((start["lng"], start["lat"]), (end["lng"], end["lat"])) * DETOUR

    return {"distance_m": round(distance), "eta_s": round(distance / SPEED_MS), "source": "estimated"}


def road_travel(distance_m: float) -> dict:

    # Road distance from the router; time at the same flood travel speed the map uses to move teams.
    return {"distance_m": round(distance_m), "eta_s": round(distance_m / SPEED_MS), "source": "road"}


def reach(eta_min: float, priority: str | None) -> float:

    limit = LIMIT_MIN.get(priority or "standard", LIMIT_MIN["standard"])

    if eta_min <= limit:
        return 1.0

    return max(MIN_REACH, 1 - (1 - MIN_REACH) * (eta_min - limit) / (2 * limit))


def _duration(minutes: float) -> str:

    return f"{round(minutes)} min" if minutes < 90 else f"{minutes / 60:.1f} h"


def rank(group: dict, candidates: list[dict], flood_level: str | None = None) -> list[dict]:

    """
    candidates: teams already known to be free, each with "travel" ({distance_m, eta_s, source}).
    Returns the best first, each with its score parts, reasons and warnings.
    """

    rules = _need_rules(group, flood_level)
    people = max(1, int(group.get("people") or 1))
    out = []

    for team in candidates:
        travel = team["travel"]
        cap_score, reasons, warnings = _capability(team, rules)
        size_score, size_reason, size_warning = _capacity(team, people)
        care_score, care_reason, care_warning = _care(team, group)
        eta_min = travel["eta_s"] / 60
        travel_score = exp(-eta_min / TRAVEL_SCALE_MIN)

        parts = {
            "capability": round(WEIGHTS["capability"] * cap_score, 1),
            "travel": round(WEIGHTS["travel"] * travel_score, 1),
            "capacity": round(WEIGHTS["capacity"] * size_score, 1),
            "care": round(WEIGHTS["care"] * care_score, 1),
        }
        km = travel["distance_m"] / 1000
        how = "by road" if travel["source"] == "road" else "estimated, straight line plus bends"
        priority = group.get("priority") or "standard"
        factor = reach(eta_min, priority)
        reasons = reasons + [r for r in (size_reason, care_reason) if r]
        reasons.append(f"{km:.1f} km away ({how}), about {_duration(eta_min)} at flood travel speed")
        warnings = warnings + [w for w in (size_warning, care_warning) if w]
        if factor < 1:
            warnings.insert(0, f"About {_duration(eta_min)} away: longer than a {priority} group should wait "
                               f"({LIMIT_MIN.get(priority, 180)} min)")
        warnings.append("Route safety unverified: no live road-closure or water-depth data")
        if (flood_level or "") in DANGER_LEVELS:
            warnings.append("The area is at flood danger level: roads near the group may be under water")

        out.append({
            "team_id": team["id"],
            "score": round(sum(parts.values()) * factor),
            "parts": {**parts, "reach": round(factor, 2)},
            "capability_match": round(cap_score, 2),
            "distance_m": travel["distance_m"],
            "eta_s": travel["eta_s"],
            "distance_source": travel["source"],
            "route_safety": "unverified",
            "reasons": reasons,
            "warnings": warnings,
        })

    # A team that can meet none of the needs is never put above one that can.
    out.sort(key=lambda r: (r["capability_match"] == 0, -r["score"], r["eta_s"], r["team_id"]))

    for i, item in enumerate(out):
        item["rank"] = i + 1

    return out
