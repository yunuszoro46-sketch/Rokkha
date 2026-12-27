from datetime import date

from fastapi import APIRouter, HTTPException

from app.modules.scenario import service, simulation

router = APIRouter(prefix="/scenario", tags=["Scenario"])


@router.get("")
async def get_window():

    """The demo/live mode, the scenario's today, and every day of the week with levels and counts."""

    return await service.window()


@router.get("/day")
async def get_day(day: date):

    """One day: levels, counts, alerts and (demo) satellite, rain and facility estimates."""

    return await service.day_view(day)


@router.get("/history")
async def get_history():

    """The first past day that can be opened, and past flood periods with the day satellites saw most flooding."""

    return service.history_range()


@router.get("/simulation")
async def get_simulation(flood: str | None = None):

    """A real past flood, or any past date (?flood=2019-07-15), played day by day: the model's levels for each date and what the satellites saw. Always labelled `simulated`."""

    found = await simulation.week(flood)
    if found is None:
        raise HTTPException(status_code=404, detail="Unknown flood, or a date that is not on record. The answer without `flood` lists the floods to choose from.")
    return found


@router.get("/rivers")
async def get_rivers():

    """Daily river flow for the followed river sites (demo only; empty in live mode)."""

    return await service.rivers()


@router.get("/shelters")
async def get_shelters():

    """Simulated shelters near every demo area, each marked `demo` (demo only; empty in live mode)."""

    return await service.shelters()
