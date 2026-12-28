from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from apps.api.app.schemas.responses import AnprResult
from apps.api.app.schemas.vehicle import Plate, VehicleInput, VehicleUpdate
from apps.api.app.schemas.visit import EntrySnapshot, VisitPublic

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


class EvidenceImages(BaseModel):
    media_type: Literal["image/jpeg", "image/png", "image/webp", "image/bmp"]
    vehicle_base64: str
    crops_base64: list[str]


class RetentionPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    days: Annotated[int, Field(strict=True, ge=1, le=36500)]
    version: Annotated[int, Field(strict=True, ge=0)]


class EvidencePreview(BaseModel):
    status: Literal["AVAILABLE", "MISSING", "EXPIRED"]
    expired_at: datetime | None
    direction: Direction
    plate: str | None
    source: str | None
    frame: int | None
    captured_at: datetime | None
    missing_reason: str | None
    images: EvidenceImages | None
    reads: list[PlateRead]


class CaptureResult(BaseModel):
    storage_warning: str | None = None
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


class CheckoutTarget(ExitRequest):
    visit_id: UUID
    expected_version: Annotated[int, Field(strict=True, ge=1)]


class CheckoutRequest(CheckoutTarget):
    checkout_id: UUID | None = None
    request_id: UUID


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


class CashRequest(CheckoutRequest):
    checkout_id: UUID
    amount_rupiah: Annotated[int, Field(strict=True, gt=0)]


class CashEvidence(CheckoutTarget):
    checkout_id: UUID
    amount_rupiah: Annotated[int, Field(strict=True, gt=0)]
    cash_received: Annotated[bool, Field(strict=True)]

    @field_validator("cash_received")
    @classmethod
    def require_cash(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Confirm receipt of the full cash amount.")
        return value


class CashConfirmation(CashEvidence):
    request_id: UUID


class CashReconciliation(CashEvidence):
    reason: Annotated[str, Field(min_length=1, max_length=500)]
    clean_reason = field_validator("reason")(VehicleUpdate.clean_reason.__func__)

    @field_validator("reason")
    @classmethod
    def require_reason(cls, value: str | None) -> str:
        if not value:
            raise ValueError("Describe how the cash was verified.")
        return value


class CashReview(BaseModel):
    status: Literal["clear", "reserved", "reported", "settled", "cancelled"]


class ParkingReceipt(BaseModel):
    model_config = ConfigDict(from_attributes=True, frozen=True)
    request_id: UUID
    visit_id: UUID
    checkout_id: UUID
    plate: str
    method: Literal["CASH", "NO_PAYMENT_REQUIRED"]
    amount_rupiah: int
    actor_id: UUID
    actor_name: str
    settled_at: datetime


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
    state: Literal["CHECKOUT_PENDING", "ACTIVE", "AWAITING_DEPARTURE"]
    version: int
    checkout: CheckoutPublic
    receipt: ParkingReceipt | None = None
    opening_authorized: bool = False


class DepartureSimulation(CheckoutTarget):
    request_id: UUID
    settlement_id: UUID
    outcome: Literal["opened", "fault", "timeout", "passed"]
    verified_position: Literal["same_vehicle_waiting", "departed"] | None = None

    @model_validator(mode="after")
    def require_position(self):
        required = {"opened": "same_vehicle_waiting", "passed": "departed"}
        if self.verified_position != required.get(self.outcome):
            raise ValueError("Verify the vehicle and its position before continuing.")
        return self


class ExitEvent(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    request_id: UUID
    command: Literal[
        "confirm_checkout",
        "settle_checkout",
        "exit_opened",
        "exit_fault",
        "exit_timeout",
    ]
    occurred_at: datetime


class ExitResult(BaseModel):
    action: Literal[
        "checkout",
        "resume_checkout",
        "verify_settlement",
        "completed",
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
    simulation_enabled: bool = False
    checkout: CheckoutPublic | None = None
    can_cancel: bool = False
    cash_status: Literal["reserved", "reported"] | None = None
    cash_reference: UUID | None = None
    receipt: ParkingReceipt | None = None


ReviewAction = Literal["escalate", "release", "correct", "recover", "no_entry"]


class ReviewDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: ReviewAction
    revision: Annotated[str, Field(min_length=1, max_length=200)]
    reason: Annotated[str, Field(min_length=1, max_length=500)]
    verified: Annotated[bool, Field(strict=True)] = False
    plate: Plate | None = None
    clean_reason = field_validator("reason")(VehicleUpdate.clean_reason.__func__)

    @model_validator(mode="after")
    def validate_decision(self):
        if not self.reason:
            raise ValueError("Record a reason for review.")
        if self.action != "escalate" and not self.verified:
            raise ValueError("Check the physical vehicle and evidence first.")
        if self.action == "correct":
            self.plate = VehicleInput.clean_plate(self.plate)
        elif self.plate is not None:
            raise ValueError("Only identification can change the plate.")
        return self


class ReviewRecord(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    actor_name: str
    recorded_at: datetime
    reason: str
    before: str
    after: str
    evidence_id: UUID
    outcome: str


class ReviewDetail(BaseModel):
    photo_attempts: list[UUID] = Field(default_factory=list)
    revision: str
    plate: str | None
    state: str
    attempt: AttemptPublic | None
    evidence_id: UUID
    evidence_time: datetime | None
    evidence: str
    saved_terms: EntrySnapshot | None
    actions: list[ReviewAction]
    history: list[ReviewRecord]


class ReviewResult(BaseModel):
    record: ReviewRecord
    corrected: AttemptPublic | None = None
