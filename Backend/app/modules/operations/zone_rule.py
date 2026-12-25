"""The one zone rule (no I/O, no other operations module), so every module can ask it."""

from app.modules.geospatial.service import district_by_pcode
from app.modules.operations import geo


def district_of(lng: float, lat: float) -> str | None:

    return (geo.area_of(lng, lat) or {}).get("district_pcode")


def zone_name(pcode: str | None) -> str | None:

    row = district_by_pcode(pcode) if pcode else None

    return None if row is None else row["name"]


def refusal(team: dict, lng: float | None, lat: float | None) -> str | None:

    """Why this team may not go to that point, or None. A place outside every district is outside the zone."""

    zone = team.get("zone")

    if not zone or lng is None or lat is None or district_of(lng, lat) == zone:
        return None

    return f"Works only in the {zone_name(zone) or zone} zone"
