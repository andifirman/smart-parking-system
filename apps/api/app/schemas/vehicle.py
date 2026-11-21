import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from parking_vision.recognition.plates import PLATE_PATTERN, normalize_plate_text

Plate = Annotated[str, Field(min_length=1, max_length=32)]
CustomerName = Annotated[str, Field(max_length=100)]


class VehicleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plate: Plate
    customer_name: CustomerName | None = None

    @field_validator("plate")
    @classmethod
    def clean_plate(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("Plate cannot be empty.")
        if not re.fullmatch(r"[A-Za-z0-9\s-]+", value, flags=re.ASCII):
            raise ValueError("Use letters, numbers, spaces or hyphens for the plate.")
        plate = normalize_plate_text(value)
        if not PLATE_PATTERN.fullmatch(plate):
            raise ValueError(
                "Enter a plate with 1–3 letters, 1–4 digits and up to 3 ending letters."
            )
        return plate

    @field_validator("customer_name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if value and not value.isprintable():
            raise ValueError("Customer name must contain printable characters.")
        return value or None


class VehicleUpdate(VehicleInput):
    plate: Plate | None = None
    expected_version: Annotated[int, Field(strict=True, ge=1)]
    reason: Annotated[str, Field(max_length=500)] | None = None

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if value and not value.isprintable():
            raise ValueError("Reason must contain printable characters.")
        return value or None

    @model_validator(mode="after")
    def validate_update(self):
        if self.plate is None and "plate" in self.model_fields_set:
            raise ValueError("Plate cannot be empty.")
        if not self.model_fields_set.intersection({"plate", "customer_name"}):
            raise ValueError("Provide a plate or customer name to update.")
        return self


class VehiclePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    plate: str
    customer_name: str | None
    version: int
    created_by: UUID
    updated_by: UUID
    created_at: datetime
    updated_at: datetime


class VehiclePage(BaseModel):
    items: list[VehiclePublic]
    total: int
    offset: int
    limit: int


class VehicleChangePublic(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    vehicle_id: UUID
    actor_id: UUID
    actor_name: str
    action: Literal["registered", "updated"]
    old_plate: str | None
    new_plate: str
    old_customer_name: str | None
    new_customer_name: str | None
    reason: str | None
    created_at: datetime


class VehicleChangePage(BaseModel):
    items: list[VehicleChangePublic]
    total: int
    offset: int
    limit: int
