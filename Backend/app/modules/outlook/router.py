from fastapi import APIRouter, HTTPException

from app.modules.outlook import water_map
from app.modules.outlook.service import UnknownDistrict, country_watch, district_outlook

router = APIRouter(prefix="/outlook", tags=["Outlook"])


@router.get("/districts/{pcode}")
async def get_district_outlook(pcode: str):
    """Forecast rain for the next 16 days and the river-flow outlook for the next 30 days, live from Open-Meteo,
    with the forecast spread. Weather and river forecasts, not a flood probability."""
    try:
        return await district_outlook(pcode.upper())
    except UnknownDistrict:
        raise HTTPException(status_code=404, detail=f"Unknown district {pcode}")


@router.get("/watch")
async def get_country_watch():
    """The 5-day watch signal of every district (forecast rain, with the local river's expected rise). A weather and
    river notice tested on 2024-2025 forecasts, not a flood probability and not an alert."""
    return await country_watch()


@router.get("/water-map")
async def get_water_map(flood: str | None = None):
    """Rain in every district and the direction of nine rivers, day by day, for the animated map: today and five days
    ahead, or the stored record of a real past flood (?flood=2020-07) or any past date
    (?flood=2019-07-15). Not a flood forecast."""
    found = await (water_map.replay(flood) if flood else water_map.live())
    if found is None:
        raise HTTPException(status_code=404, detail="Unknown past flood, or a date that is not on record")
    return found
