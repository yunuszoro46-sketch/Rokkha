"""
What follows from the district levels: where the simulated people in need are.

The demo rescue world works in the districts the scenario puts in the most danger on its day,
so the rescue panel always shows people where the flood map shows red.
"""

from datetime import date
from functools import lru_cache

from app.modules.scenario import data, levels
from app.modules.scenario.world import js_round, world

AREA_COUNT = 6


@lru_cache(maxsize=4)
def operating_areas(today: date) -> tuple[dict, ...]:

    """The six districts with the highest chance on `today` (danger first), each with a centre point."""

    rows = world(today).days[today]["predictions"]
    rank = {levels.DANGER: 0, levels.GET_READY: 1, levels.LOW: 2}
    ranked = sorted((r for r in rows if r["level"] in rank and r["pcode"] in data.centres()),
                    key=lambda r: (rank[r["level"]], -r["probability"], r["name"]))

    out = []
    for row in ranked[:AREA_COUNT]:
        lng, lat = data.centres()[row["pcode"]]
        out.append({"id": row["name"].lower().replace(" ", "-"), "name": row["name"], "pcode": row["pcode"],
                    "lng": lng, "lat": lat, "level": row["level"], "probability": row["probability"],
                    # More water, more people asking for help.
                    "people": js_round(20 + 40 * row["probability"])})

    return tuple(out)
