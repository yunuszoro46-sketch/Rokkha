from fastapi import APIRouter, HTTPException

from app.modules.outlook.service import UnknownDistrict, district_outlook

router = APIRouter(prefix="/outlook", tags=["Outlook"])


@router.get("/districts/{pcode}")
async def get_district_outlook(pcode: str):
    """Forecast rain for the next 16 days and the river-flow outlook for the next 30 days, live from Open-Meteo,
    with the forecast spread. Weather and river forecasts, not a flood probability."""
    try:
        return await district_outlook(pcode.upper())
    except UnknownDistrict:
        raise HTTPException(status_code=404, detail=f"Unknown district {pcode}")
