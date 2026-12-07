from datetime import datetime, timezone

from app.core.database import get_db
from app.modules.accounts import repository as accounts
from app.modules.operations.teams import TEAM_DEFAULTS
from app.modules.rescue.repository import TEAMS, _team_to_api


async def list_pending() -> list[dict]:

    return await accounts.list_pending()


TEAM_FIELDS = ("color", "capabilities", "base")


async def find_team(team_id: str) -> dict | None:

    document = await get_db()[TEAMS].find_one({"_id": team_id})

    if document is None:
        return None

    return {
        **_team_to_api(document),
        **{k: v for k, v in document.items() if k in TEAM_DEFAULTS and k != "demo"},
        "demo": bool(document.get("demo", False)),
    }


async def update_team(team_id: str, fields: dict) -> dict | None:

    if fields:
        await get_db()[TEAMS].update_one({"_id": team_id}, {"$set": fields})

    return await find_team(team_id)


# ==========================================
# DEMO WORLD
# ==========================================

SETTINGS = "ops_settings"


async def demo_enabled() -> bool:

    document = await get_db()[SETTINGS].find_one({"_id": "demo_world"})

    return True if document is None else bool(document.get("enabled", True))


async def set_demo_enabled(enabled: bool) -> None:

    await get_db()[SETTINGS].update_one({"_id": "demo_world"}, {"$set": {"enabled": enabled}}, upsert=True)


async def ensure_team(name: str, organization: str, fields: dict) -> None:

    # Idempotent: an existing team of that name keeps its (possibly moderator-edited) fields.
    await get_db()[TEAMS].update_one(
        {"organization": organization, "name": name},
        {"$setOnInsert": {"_id": f"demo-team:{name}", "created_at": datetime.now(timezone.utc), **fields}},
        upsert=True,
    )


async def list_demo_teams() -> list[dict]:

    ids = [d["_id"] async for d in get_db()[TEAMS].find({"demo": True}, {"_id": 1}).sort("name", 1)]
    found = [await find_team(i) for i in ids]

    return [t for t in found if t]
