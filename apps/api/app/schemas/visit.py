from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)

from apps.api.app.models.visit import VisitState
from apps.api.app.schemas.vehicle import Plate, VehicleInput, VehicleUpdate


class VisitOperation(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)
    request_id: UUID
    occurred_at: AwareDatetime
    reason: Annotated[str, Field(max_length=500)] | None = None
    clean_reason = field_validator("reason")(VehicleUpdate.clean_reason.__func__)

    @field_validator("occurred_at")
    @classmethod
    def utc(cls, value: datetime) -> datetime:
        return value.astimezone(timezone.utc)


class AuthorizeEntry(VisitOperation):
    command: Literal["authorize_entry"] = "authorize_entry"
    attempt_id: UUID
    lane: Annotated[str, Field(min_length=1, max_length=64)]
    plate: Plate
    clean_plate = field_validator("plate")(VehicleInput.clean_plate.__func__)

    @field_validator("lane")
    @classmethod
    def clean_lane(cls, value: str) -> str:
        if not value.strip() or not value.isprintable():
            raise ValueError("Provide a lane identifier.")
        return value.strip()


class VisitCommand(VisitOperation):
    visit_id: UUID
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    command: Literal[
        "confirm_entry",
        "cancel_entry",
        "confirm_checkout",
        "cancel_checkout",
        "settle_checkout",
        "confirm_departure",
    ]

    @model_validator(mode="after")
    def require_cancellation_reason(self):
        if self.command in ("cancel_entry", "cancel_checkout") and not self.reason:
            raise ValueError("Record a reason for cancellation.")
        return self


class VisitPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    attempt_id: UUID
    lane: str
    plate: str
    vehicle_id: UUID | None
    state: VisitState
    version: int
    entered_at: datetime | None
    departed_at: datetime | None
