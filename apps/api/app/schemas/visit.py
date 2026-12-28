from datetime import date, datetime, timezone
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
from apps.api.app.schemas.membership_config import MembershipBenefit
from apps.api.app.schemas.pricing import ParkingRateInput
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


class EntrySimulation(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    request_id: UUID
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    outcome: Literal["passed", "reversed", "timeout"]


class EntryRate(ParkingRateInput):
    id: UUID
    version: int


class EntryMembership(BaseModel):
    id: UUID
    version: int
    start_date: date
    expires_on: date
    suspended: bool
    eligible: bool


class EntryBenefit(MembershipBenefit):
    version: int


class EntrySnapshot(BaseModel):
    rate: EntryRate
    registered_vehicle_id: UUID | None
    membership: EntryMembership | None
    benefit: EntryBenefit | None

    @model_validator(mode="after")
    def validate_benefit(self):
        if bool(self.membership and self.membership.eligible) != bool(self.benefit):
            raise ValueError("Eligibility and entry benefit disagree.")
        return self


class VisitCommand(VisitOperation):
    entry_snapshot: EntrySnapshot | None = None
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
    def validate_evidence(self):
        if (self.command == "confirm_entry") != (self.entry_snapshot is not None):
            raise ValueError("Only confirmed entry requires a financial snapshot.")
        if self.command in ("cancel_entry", "cancel_checkout") and not self.reason:
            raise ValueError("Record a reason for cancellation.")
        return self


class CheckoutCommand(VisitCommand):
    exit_attempt_id: UUID
    plate: Plate
    checkout_id: UUID | None = None


class SettlementCommand(VisitCommand):
    command: Literal["settle_checkout"] = "settle_checkout"
    checkout_id: UUID
    exit_attempt_id: UUID
    amount_rupiah: Annotated[int, Field(strict=True, ge=0)]
    cash_received: Annotated[bool, Field(strict=True)]


class DepartureCommand(VisitCommand):
    command: Literal["exit_opened", "exit_fault", "exit_timeout", "confirm_departure"]
    exit_attempt_id: UUID
    settlement_id: UUID
    plate: Plate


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
    actual_microseconds: int | None
    entry_snapshot: EntrySnapshot | None
    entry_review: EntrySimulation | None = None


VisitView = Literal[
    "open",
    "pending",
    "inside",
    "checkout",
    "departure",
    "exceptions",
    "reviewed",
    "history",
]


class VisitSummary(BaseModel):
    id: UUID
    scope: Literal["visit", "attempt"]
    state: (
        VisitState | Literal["HELD", "REVIEW", "RETRY", "VERIFIED", "READY", "REVIEWED"]
    )
    plate: str | None
    lane: str
    entry_source: str | None
    exit_source: str | None
    updated_at: datetime | None
    entered_at: datetime | None
    departed_at: datetime | None
    amount_rupiah: int | None
    settlement: Literal["CASH", "NO_PAYMENT_REQUIRED"] | None
    settled_at: datetime | None
    issue: (
        Literal[
            "duplicate_entry",
            "unmatched_exit",
            "escalated",
            "identity",
            "history",
            "entry_timeout",
            "entry_observed",
            "cash_reserved",
            "cash_reported",
            "exit_fault",
            "exit_timeout",
        ]
        | None
    )
    barrier_opened: bool


class VisitQueue(BaseModel):
    pending_entry: int
    inside: int
    items: list[VisitSummary]
    has_more: bool
