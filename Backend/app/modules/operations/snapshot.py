"""
One shared picture for every screen: teams, people in need, coverage and suggestions (GET /ops/state),
a privacy-safe public version (GET /ops/public) and the change version that lets clients poll cheaply.

Per request: one query per collection (SOS, teams, chat, settings, predictions) plus the SOS "newest
change" lookup; nothing per item. The demo world is computed, not stored.
"""

from datetime import datetime, timezone

from app.core.config import settings
from app.modules.operations import access, coverage, demo_world, geo, repository, teams
from app.modules.prediction import service as prediction_service
from app.modules.rescue import repository as rescue_repository
from app.modules.rescue import service as rescue_service

CHAT = "ops_chat"
BUCKET_S = 30  # while the demo world runs, the picture changes on its own: a new version every 30 s
MAX_REQUESTS = 2000
ACTIVE = ("en_route", "on_site", "returning")
FAKE_NAMES = ["Rahim", "Karima", "Abdul", "Shirin", "Jamal", "Nasima", "Habib", "Fatema", "Rafiq", "Morjina"]


# ==========================================
# VERSION
# ==========================================

def _aware(moment: datetime) -> datetime:

    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _compose(stamps: list, demo_on: bool, now: datetime) -> str:

    known = [_aware(s) for s in stamps if s]
    text = max(known).astimezone(timezone.utc).isoformat(timespec="milliseconds") if known else "0"

    if demo_on:
        bucket = int(_aware(now).timestamp()) // BUCKET_S * BUCKET_S
        text += "~demo-" + datetime.fromtimestamp(bucket, timezone.utc).isoformat()

    return text


async def _settings() -> tuple[datetime | None, bool]:

    # The newest settings change and whether the demo world is on (same rule as demo_world.enabled()).
    documents = await repository.settings_documents()
    latest = max((_aware(d["updated_at"]) for d in documents if d.get("updated_at")), default=None)
    toggle = next((d for d in documents if d["_id"] == "demo_world"), None)
    on = settings.DEMO_WORLD_ENABLED and (toggle is None or bool(toggle.get("enabled", True)))

    return latest, on


async def version(now: datetime | None = None) -> str:

    """Changes whenever any SOS, team, chat message or setting changes, and every 30 s while the demo world is on."""

    now = now or rescue_repository.now()
    stamps = [await repository.latest_update(c) for c in (rescue_repository.REQUESTS, rescue_repository.TEAMS, CHAT)]
    latest, demo_on = await _settings()

    return _compose(stamps + [latest], demo_on, now)


# ==========================================
# PEOPLE
# ==========================================

def _core(id_: str, kind: str, lng: float, lat: float, approximate: bool, source: dict, waited_min: float,
          status: str, team_id: str | None, demo: bool) -> dict:

    # What every viewer with a people list sees, plus the fields the triage rule needs.
    return {"id": id_, "kind": kind, "lng": lng, "lat": lat, "approximate": approximate,
            "status": status, "needs": source.get("needs") or [], "people": source.get("people", 1),
            "vulnerable": source.get("vulnerable") or [], "team_id": team_id, "demo": demo,
            "serious_injury": bool(source.get("serious_injury")), "water_rising": bool(source.get("water_rising")),
            "waited_min": waited_min}


def _real(request: dict, now: datetime) -> dict | None:

    location = request.get("location")

    if location:
        lng, lat = location["coordinates"]
        approximate = False
    else:  # described place only: its upazila, else its district (drawn as approximate)
        place = request.get("place") or {}
        district = place.get("district_pcode") or (request.get("district") or {}).get("pcode")
        point = geo.approximate_point(district, place.get("upazila"))
        if point is None:
            return None
        lng, lat, _ = point
        approximate = True

    waited = (_aware(now) - _aware(request.get("received_at") or now)).total_seconds() / 60

    return _core(request["id"], "sos", lng, lat, approximate, request, waited, request["status"],
                 (request.get("team") or {}).get("id"), False)


def _real_details(request: dict, user: dict, kind: str) -> dict:

    if kind == "demo_moderator":  # anonymous pins only (6.6)
        return {}

    shown = rescue_service.for_viewer(request, user)  # contact details only for the teams on it, and moderators

    return {"name": shown.get("contact_name"), "phone": shown.get("contact_phone"), "place": shown.get("place"),
            "note": shown.get("note"), "reference": shown.get("reference")}


def _demo_details(person: dict) -> dict:

    # Made up, like the person: safe for every viewer with a people list.
    n = int(person["id"].rsplit(":", 1)[1])
    area, _, landmark = person["place"].partition(", ")

    return {"name": f"{FAKE_NAMES[n % len(FAKE_NAMES)]} (demo)", "phone": f"+880 1000-{n:06d}",
            "place": {"area": area, "landmark": landmark or None}, "note": person["note"],
            "reference": f"DEMO-{person['area_id'][:3].upper()}-{n:02d}"}


def _helped(team_views: list[dict]) -> dict[str, tuple[str, str]]:

    # Demo people a team is heading to / working at: person id -> (status, team id).
    out = {}

    for team in team_views:
        target = (team.get("order") or {}).get("target") or {}
        if team["status"] in ("en_route", "on_site") and str(target.get("ref") or "").startswith("demo:"):
            out[target["ref"]] = ("en_route" if team["status"] == "en_route" else "arrived", team["id"])

    return out


def _anonymous_order(team: dict) -> dict:

    # A real team's order label can be an SOS reference or a typed place: not for the demo moderator.
    order = team.get("order")

    if team.get("demo") or not order or not order.get("target"):
        return team

    return {**team, "order": {**order, "target": {**order["target"], "label": None}}}


def _shown(person: dict) -> dict:

    area = geo.area_of(person["lng"], person["lat"])
    hidden = ("serious_injury", "water_rising", "waited_min")

    return {**{k: v for k, v in person.items() if k not in hidden},
            "priority": coverage.priority(person), "area_pcode": area["pcode"] if area else None}


# ==========================================
# THE PICTURE
# ==========================================

def _simulated(team: dict) -> bool:

    return bool(team.get("demo")) and str(team["id"]).startswith(demo_world.ID_PREFIX)


async def _risk(now: datetime) -> dict[str, float]:

    stored = await prediction_service.stored_predictions(_aware(now).astimezone(demo_world.DHAKA).date())

    return {row["pcode"]: row.get("probability") or 0 for row in (stored or {}).get("predictions", [])}


async def _picture(user: dict | None, kind: str, since: str | None) -> dict | None:

    now = rescue_repository.now()
    sos_latest = await repository.latest_update(rescue_repository.REQUESTS)
    chat_latest = await repository.latest_update(CHAT)
    settings_latest, demo_on = await _settings()

    if demo_on:
        await demo_world.ensure_demo_teams()  # once per process

    all_teams = await repository.list_teams()
    current = _compose([sos_latest, chat_latest, settings_latest] + [t.get("updated_at") for t in all_teams], demo_on, now)

    if since is not None and since == current:
        return None

    requests = await rescue_repository.list_requests({"status": {"$in": rescue_service.OPEN}}, MAX_REQUESTS)
    risk = await _risk(now)

    simulated, persons, served = [], [], set()
    if demo_on:
        persons = demo_world.people(_aware(now).astimezone(demo_world.DHAKA).date())
        simulated, served = demo_world.advance([t for t in all_teams if _simulated(t) and t.get("base")], persons, now)

    team_views = [teams.view(t, now) for t in simulated + [t for t in all_teams if not _simulated(t)]]
    helped = _helped(team_views)

    people, details = [], {}
    for request in requests:
        core = _real(request, now)
        if core is not None:
            people.append(core)
            details[core["id"]] = request
    for person in persons:
        if person["id"] not in served:
            status, team_id = helped.get(person["id"], ("available", None))
            people.append(_core(person["id"], "demo", person["lng"], person["lat"], False, person,
                                person["waited_min"], status, team_id, True))
            details[person["id"]] = person

    areas = coverage.areas(people, team_views, risk, now)
    suggestions = coverage.suggest(areas, team_views, now)
    shown = [_shown(p) for p in people]

    if user is not None:  # personal fields, per viewer rights
        for p in shown:
            source = details[p["id"]]
            p.update(_demo_details(source) if p["demo"] else _real_details(source, user, kind))

    if kind == "demo_moderator":  # it can only act on the demo world, and sees real SOS anonymously
        suggestions = [s for s in suggestions if s["demo"]]
        team_views = [_anonymous_order(t) for t in team_views]

    return {
        "version": current,
        "teams": team_views,
        "people": shown,
        "areas": areas,
        "suggestions": suggestions,
        "demo_world": demo_on,
        "counts": {
            "teams_active": sum(t["status"] in ACTIVE for t in team_views),
            "under_served": sum(a["state"] in ("red", "amber") for a in areas),
            "open_requests": len(shown),
        },
    }


async def state(user: dict, since: str | None = None) -> dict | None:

    """The member / moderator view; None when `since` is still the current version (answer 304)."""

    kind = access.viewer_kind(user)
    picture = await _picture(user, kind, since)

    if picture is None:
        return None

    team = user.get("team") if kind == "member" else None

    return {"version": picture["version"], "viewer": {"kind": kind, "team_id": team["id"] if team else None},
            **{k: v for k, v in picture.items() if k != "version"}}


async def public(since: str | None = None) -> dict | None:

    """Aggregates only: teams, area coverage and counts. No people list, no personal field."""

    picture = await _picture(None, "public", since)

    if picture is None:
        return None

    return {
        "version": picture["version"],
        "teams": [{k: t.get(k) for k in ("id", "name", "color", "status", "position", "demo")} for t in picture["teams"]],
        "areas": [{k: a[k] for k in ("pcode", "name", "state", "waiting", "by_need", "demo")} for a in picture["areas"]],
        "counts": picture["counts"],
    }
