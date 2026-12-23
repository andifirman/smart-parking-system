from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from apps.api.app.schemas.responses import AnprResult
from apps.api.app.schemas.vehicle import Plate, VehicleInput, VehicleUpdate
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


class CheckoutRequest(ExitRequest):
    request_id: UUID
    visit_id: UUID
    expected_version: Annotated[int, Field(strict=True, ge=1)]


class CancelCheckoutRequest(CheckoutRequest):
    checkout_id: UUID
    unpaid_confirmed: Annotated[bool, Field(strict=True)]
    reason: Annotated[str, Field(max_length=500)]
    clean_reason = field_validator("reason")(VehicleUpdate.clean_reason.__func__)

    @model_validator(mode="after")
    def require_unpaid(self):
        if not self.unpaid_confirmed or not self.reason:
            raise ValueError(
                "Verify no payment or pending collection and give a reason."
            )
        return self


class CheckoutPublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    visit_id: UUID
    confirmed_at: datetime
    billable_microseconds: int
    regular_rupiah: int
    discount_rupiah: int
    payable_rupiah: int


class CheckoutResult(BaseModel):
    state: Literal["CHECKOUT_PENDING", "ACTIVE"]
    version: int
    checkout: CheckoutPublic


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
    checkout: CheckoutPublic | None = None
    can_cancel: bool = False
