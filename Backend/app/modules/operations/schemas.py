from datetime import datetime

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
