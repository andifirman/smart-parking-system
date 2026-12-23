from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from apps.api.app.schemas.responses import AnprResult
from apps.api.app.schemas.vehicle import Plate, VehicleInput
from apps.api.app.schemas.visit import VisitPublic

Direction = Literal["entry", "exit"]
MAX_READS = 3


class PlateReview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    direction: Direction
    expected_reads: Annotated[int, Field(strict=True, ge=0, le=MAX_READS)]
    decision: Literal["verified", "unverifiable"]
    plate: Plate | None = None

    @model_validator(mode="after")
    def verify(self):
        if self.decision == "verified":
            self.plate = VehicleInput.clean_plate(self.plate)
        elif self.plate is not None:
            raise ValueError("An unverified attempt cannot include a final plate.")
        return self


class PlateRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    plate_text: str
    status: Literal["ACCEPT", "REVIEW", "REJECT"]
    detection_confidence: float
    ocr_confidence: float


class AttemptPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    direction: Direction
    lane: str
    reads: list[list[PlateRead]]
    status: Literal["RETRY", "REVIEW", "READY", "VERIFIED", "DENIED", "HELD"]
    plate: str | None
    source: Literal["ANPR", "CORRECTED", "MANUAL"] | None


class CaptureResult(BaseModel):
    attempt: AttemptPublic
    result: AnprResult


class EntryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    direction: Literal["entry"]
    lane: Literal["entry-1"]
    plate: Plate
    clean_plate = field_validator("plate")(VehicleInput.clean_plate.__func__)


class EntryResult(EntryRequest):
    attempt_id: UUID
    visit_id: UUID
    state: Literal["PENDING_ENTRY"]
    version: int
    entry_pricing: Literal["regular", "member"]
    opening_authorized: bool
    simulation_enabled: bool


class ExitRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    direction: Literal["exit"]
    lane: Literal["exit-1"]
    plate: Plate
    clean_plate = field_validator("plate")(VehicleInput.clean_plate.__func__)


class ExitEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    request_id: UUID
    command: Literal["confirm_checkout", "settle_checkout"]
    occurred_at: datetime


class ExitResult(BaseModel):
    action: Literal[
        "checkout",
        "resume_checkout",
        "verify_settlement",
        "recover_entry",
        "unmatched",
        "ambiguous",
        "review_history",
    ]
    visit: VisitPublic | None = None
    registered_plate: str | None = None
    customer_name: str | None = None
    entry_attempt: AttemptPublic | None = None
    event: ExitEvent | None = None
