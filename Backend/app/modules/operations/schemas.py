from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.rescue.schemas import TeamCreate


class PendingAccount(BaseModel):

    id: str
    name: str
    email: str
    created_at: datetime


class PendingAccountsResponse(BaseModel):

    accounts: list[PendingAccount]


class ApproveRequest(BaseModel):

    # Exactly one: an existing team, or a new one to create.
    team_id: str | None = Field(default=None, min_length=1, max_length=64)
    new_team: TeamCreate | None = None

    @model_validator(mode="after")
    def exactly_one(self):

        if (self.team_id is None) == (self.new_team is None):
            raise ValueError("Send exactly one of team_id or new_team.")

        return self


# Bangladesh and its waters, as used by the rest of the product.
MIN_LNG, MIN_LAT, MAX_LNG, MAX_LAT = 87.4, 20.3, 93.3, 26.9

Capability = Literal["boat", "medical", "food_water", "evacuation"]


class Point(BaseModel):

    lng: float = Field(ge=MIN_LNG, le=MAX_LNG)
    lat: float = Field(ge=MIN_LAT, le=MAX_LAT)


class TeamPatch(BaseModel):

    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    capabilities: list[Capability] | None = None
    base: Point | None = None


class DemoWorldToggle(BaseModel):

    enabled: bool
