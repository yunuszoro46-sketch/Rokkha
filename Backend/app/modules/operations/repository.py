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
