from fastapi import APIRouter, Depends, HTTPException, Query, Response

from app.modules.accounts import repository as accounts_repository
from app.modules.accounts.schemas import UserResponse
from app.modules.admin import audit
from app.modules.operations import access, repository
from app.modules.operations import chat, orders, snapshot, teams
from app.modules.accounts.router import current_user
from app.modules.operations.schemas import (
    ApproveRequest, ChatMessage, ChatMessages, ChatPost, DemoWorldToggle, OrderRequest, PendingAccountsResponse, PublicState, TeamPatch, TeamStatusUpdate,
)
from app.modules.rescue import repository as rescue_repository
from app.modules.rescue import service as rescue_service


router = APIRouter(
    prefix="/ops",
    tags=["Command centre"]
)


# ==========================================
# THE SHARED PICTURE
# ==========================================

SINCE = Query(default=None, max_length=100, description="The version from the last answer: 304 when nothing changed.")


@router.get("/state")
async def ops_state(since: str | None = SINCE, user: dict = Depends(access.member_or_moderator)):

    picture = await snapshot.state(user, since)

    return Response(status_code=304) if picture is None else picture


@router.get("/public", response_model=PublicState, responses={304: {"description": "Nothing changed since `since`."}})
async def ops_public(since: str | None = SINCE):

    picture = await snapshot.public(since)

    return Response(status_code=304) if picture is None else picture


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


async def _run(action):

    try:
        return await action
    except orders.OrderError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)


@router.post("/teams/me/status")
async def team_status(data: TeamStatusUpdate, user: dict = Depends(current_user)):

    # A team member's buttons: on site / done / returning / available (+ optional phone location).
    location = data.location.model_dump() if data.location else None
    outcome = data.outcome.model_dump() if data.outcome else None

    return await _run(orders.set_status(user, data.status, location, outcome))


@router.post("/teams/{team_id}/order")
async def order_team(team_id: str, data: OrderRequest, user: dict = Depends(access.moderator)):

    return await _run(orders.send(team_id, data.target.model_dump(), data.route, data.distance_m, data.eta_s, user,
                                  as_support=data.as_support))


@router.post("/teams/{team_id}/recall")
async def recall_team(team_id: str, user: dict = Depends(access.moderator)):

    return await _run(orders.recall(team_id, user))


# ==========================================
# DEMO WORLD
# ==========================================

@router.put("/demo-world")
async def set_demo_world(data: DemoWorldToggle, moderator: dict = Depends(access.real_moderator)):

    await repository.set_demo_enabled(data.enabled)
    await audit.record(moderator, "demo_world_toggled", "setting", "demo_world", "Demo world", details={"enabled": data.enabled})

    return {"enabled": data.enabled}


# ==========================================
# CHAT
# ==========================================

@router.get("/chat", response_model=ChatMessages)
async def chat_read(channel: str = Query(max_length=80), after: str | None = Query(default=None, max_length=60),
                    user: dict = Depends(access.member_or_moderator)):

    try:
        return {"messages": await chat.read(user, channel, after)}
    except chat.ChatError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)


@router.post("/chat", response_model=ChatMessage, status_code=201)
async def chat_post(data: ChatPost, user: dict = Depends(access.member_or_moderator)):

    try:
        return await chat.post(user, data.channel, data.text)
    except chat.ChatError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)
