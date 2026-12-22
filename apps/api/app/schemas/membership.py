from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from apps.api.app.schemas.membership_config import (
    MembershipBenefit,
    MembershipConfigurationPublic,
)
from apps.api.app.schemas.vehicle import VehicleInput, VehiclePublic, VehicleUpdate


class MembershipPaymentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: UUID
    expected_configuration_version: Annotated[int, Field(strict=True, ge=1)]
    quote_date: date
    payment_confirmed: Annotated[bool, Field(strict=True)]

    @field_validator("payment_confirmed")
    @classmethod
    def confirm_payment(cls, value: bool) -> bool:
        if not value:
            raise ValueError("Confirm the displayed full payment before saving.")
        return value


class MembershipEnrollment(VehicleInput, MembershipPaymentInput):
    customer_name: Annotated[str, Field(min_length=1, max_length=100)]
    expected_vehicle_version: Annotated[int, Field(strict=True, ge=1)] | None

    @model_validator(mode="after")
    def require_customer(self):
        if not self.customer_name:
            raise ValueError("A customer name is required for membership.")
        return self


class MembershipRenewal(MembershipPaymentInput):
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    expected_vehicle_version: Annotated[int, Field(strict=True, ge=1)]


class MembershipStatusInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    suspended: Annotated[bool, Field(strict=True)]
    reason: Annotated[str, Field(max_length=500)] | None = None
    clean_reason = field_validator("reason")(VehicleUpdate.clean_reason.__func__)


class MembershipPublic(BaseModel):
    id: UUID
    vehicle: VehiclePublic
    version: int
    start_date: date
    expires_on: date
    suspended: bool
    status: Literal["active", "expired", "suspended"]
    eligible: bool
    created_at: datetime
    updated_at: datetime


class MembershipQuote(BaseModel):
    period_start: date
    period_end: date
    membership_start: date


class MembershipLookup(BaseModel):
    plate: str
    server_date: date
    vehicle: VehiclePublic | None
    membership: MembershipPublic | None
    configuration: MembershipConfigurationPublic | None
    benefit: MembershipBenefit | None
    quote: MembershipQuote | None
    unavailable_reason: str | None


class MembershipPage(BaseModel):
    items: list[MembershipPublic]
    total: int
    offset: int
    limit: int


class MembershipPaymentPublic(MembershipBenefit):
    id: UUID
    request_id: UUID
    membership_id: UUID
    action: Literal["enrollment", "renewal"]
    amount_rupiah: int
    method: Literal["cash", "no_payment_required"]
    validity_days: int
    configuration_version: int
    period_start: date
    period_end: date
    previous_expiry: date | None
    plate: str
    customer_name: str
    actor_id: UUID
    actor_name: str
    paid_at: datetime

    @field_validator("paid_at")
    @classmethod
    def utc_paid_at(cls, value: datetime) -> datetime:
        return value.astimezone(timezone.utc)


class MembershipPaymentPage(BaseModel):
    items: list[MembershipPaymentPublic]
    total: int
    offset: int
    limit: int


class MembershipStatusChangePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    version: int
    suspended: bool
    reason: str | None
    actor_id: UUID
    actor_name: str
    created_at: datetime


class MembershipStatusChanges(BaseModel):
    items: list[MembershipStatusChangePublic]
    total: int
    offset: int
    limit: int
