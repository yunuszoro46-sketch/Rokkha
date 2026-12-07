from fastapi import APIRouter, Depends, HTTPException

from app.modules.accounts import repository as accounts_repository
from app.modules.accounts.schemas import UserResponse
from app.modules.admin import audit
from app.modules.operations import access, repository
from app.modules.operations import teams
from app.modules.operations.schemas import ApproveRequest, DemoWorldToggle, PendingAccountsResponse, TeamPatch
from app.modules.rescue import repository as rescue_repository
from app.modules.rescue import service as rescue_service


router = APIRouter(
    prefix="/ops",
    tags=["Command centre"]
)


# ==========================================
# VOLUNTEERS WAITING FOR APPROVAL
# ==========================================

@router.get("/accounts/pending", response_model=PendingAccountsResponse)
async def pending_accounts(user: dict = Depends(access.real_moderator)):

    # Real volunteers' names and emails: never shown to the demo moderator.
    return {"accounts": await repository.list_pending()}


@router.post("/accounts/{account_id}/approve", response_model=UserResponse)
async def approve(account_id: str, data: ApproveRequest, moderator: dict = Depends(access.real_moderator)):

    target = await accounts_repository.find_user(account_id)

    if target is None or target["role"] != "rescuer":
        raise HTTPException(status_code=404, detail="Volunteer not found")

    if data.team_id is not None:
        team = await rescue_service.find_team(data.team_id)
        if team is None:
            raise HTTPException(status_code=404, detail="Team not found")
    else:
        try:
            team = await rescue_service.create_team(data.new_team.name, data.new_team.organization)
        except rescue_service.TeamExists:
            raise HTTPException(status_code=409, detail="This organisation already has a team with that name.")

    # Real volunteers never join the demo world's teams.
    if team.get("demo"):
        raise HTTPException(status_code=422, detail="This is a demo team: real accounts cannot join it.")

    after = await accounts_repository.update_user(account_id, {"team_id": team["id"], "status": "active"})
    await audit.record(moderator, "volunteer_approved", "user", account_id, after["name"], details={"team": team["name"]})

    return after


@router.post("/accounts/{account_id}/reject", response_model=UserResponse)
async def reject(account_id: str, moderator: dict = Depends(access.real_moderator)):

    target = await accounts_repository.find_user(account_id)

    if target is None or target["role"] != "rescuer":
        raise HTTPException(status_code=404, detail="Volunteer not found")

    after = await accounts_repository.update_user(
        account_id, {"status": "suspended", "status_changed_at": accounts_repository.now()}
    )
    await accounts_repository.delete_sessions_of(account_id)
    await audit.record(moderator, "volunteer_rejected", "user", account_id, after["name"])

    return after


# ==========================================
# TEAMS
# ==========================================

@router.patch("/teams/{team_id}")
async def patch_team(team_id: str, data: TeamPatch, user: dict = Depends(access.moderator)):

    team = await repository.find_team(team_id)

    if team is None:
        raise HTTPException(status_code=404, detail="Team not found")

    # The demo moderator may only touch the demo world's teams.
    if access.is_demo(user) and not team.get("demo"):
        raise HTTPException(status_code=403, detail="The demo moderator can only change demo teams.")

    fields = data.model_dump(exclude_none=True)
    updated = await repository.update_team(team_id, fields)

    return teams.view(updated, rescue_repository.now())


# ==========================================
# DEMO WORLD
# ==========================================

@router.put("/demo-world")
async def set_demo_world(data: DemoWorldToggle, moderator: dict = Depends(access.real_moderator)):

    await repository.set_demo_enabled(data.enabled)
    await audit.record(moderator, "demo_world_toggled", "setting", "demo_world", "Demo world", details={"enabled": data.enabled})

    return {"enabled": data.enabled}
