from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ParkingRateTerms(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    pricing_type: Literal["flat", "duration"]
    amount_rupiah: Annotated[int, Field(strict=True, ge=0, le=2_147_483_647)]
    duration_value: (
        Annotated[int, Field(strict=True, ge=1, le=2_147_483_647)] | None
    ) = None
    duration_unit: Literal["minutes", "hours"] | None = None

    @model_validator(mode="after")
    def validate_duration(self):
        if self.pricing_type == "flat":
            if self.duration_value is not None or self.duration_unit is not None:
                raise ValueError("Flat rates must not include a duration.")
        elif self.duration_value is None or self.duration_unit is None:
            raise ValueError(
                "Duration rates require a positive duration and minutes or hours."
            )
        return self


class ParkingRateInput(ParkingRateTerms):
    name: Annotated[str, Field(min_length=1, max_length=100)]

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value or not value.isprintable():
            raise ValueError("Enter a printable name for this rate.")
        return value


class ParkingRateUpdate(ParkingRateInput):
    expected_version: Annotated[int, Field(strict=True, ge=1)]


class DefaultRateInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    rate_id: UUID
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    expected_default_id: UUID | None


class ParkingRatePublic(ParkingRateInput):
    id: UUID
    version: int
    is_default: bool
    updated_by: UUID
    created_at: datetime
    updated_at: datetime


class ParkingRatePage(BaseModel):
    items: list[ParkingRatePublic]
    default_rate: ParkingRatePublic | None
    total: int
    offset: int
    limit: int


class ParkingRateChangePublic(ParkingRateInput):
    id: UUID
    rate_id: UUID
    actor_id: UUID
    actor_name: str
    action: Literal["created", "updated", "default_selected"]
    version: int
    previous_default_id: UUID | None
    created_at: datetime


class ParkingRateChangePage(BaseModel):
    items: list[ParkingRateChangePublic]
    total: int
    offset: int
    limit: int
