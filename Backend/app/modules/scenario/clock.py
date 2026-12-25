"""
The one demo/live switch and the day every screen starts on.

Demo: the simulated monsoon week, anchored on today's date in Bangladesh, so judges and NGOs always
see a week of rising water around the real date. Live: today in Bangladesh, from the real model's
stored predictions.
The switch is the same one moderators already use for the demo world in the rescue panel.
"""

from datetime import date, datetime

from app.core.config import settings
from app.modules.day_calendar import DHAKA, dhaka_today
from app.modules.operations import repository as ops_repository

DEMO, LIVE = "demo", "live"


async def demo_on() -> bool:

    return settings.DEMO_WORLD_ENABLED and await ops_repository.demo_enabled()


async def mode() -> str:

    if settings.SCENARIO_LIVE:
        return LIVE
    return DEMO if await demo_on() else LIVE


def today_for(current_mode: str, now: datetime | None = None) -> date:

    return dhaka_today(now)


# The rescue demo world (people, teams, areas) is generated once, for the day the server started.
DEMO_DAY = dhaka_today()
