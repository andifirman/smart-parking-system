from datetime import timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.pricing import ParkingRate, ParkingRateChange
from apps.api.app.schemas.pricing import ParkingRateInput, ParkingRateTerms


def calculate_parking_charge(terms: ParkingRateTerms, elapsed: timedelta) -> int:
    if elapsed < timedelta(0):
        raise ValueError("Parking duration cannot be negative.")
    if terms.pricing_type == "flat":
        return terms.amount_rupiah
    block = timedelta(**{terms.duration_unit: terms.duration_value})
    blocks, remainder = divmod(elapsed, block)
    return max(1, blocks + bool(remainder)) * terms.amount_rupiah


def find_rate(db: Session, rate_id: UUID) -> ParkingRate:
    rate = db.get(ParkingRate, rate_id)
    if rate is None:
        raise HTTPException(404, "Parking rate not found.")
    return rate


def current_default(db: Session, *, required: bool = False) -> ParkingRate | None:
    rate = db.scalar(select(ParkingRate).where(ParkingRate.is_default.is_(True)))
    if required and rate is None:
        raise HTTPException(
            409,
            "No default parking rate is configured. Ask an admin to select one in Pricing.",
        )
    return rate


def check_version(rate: ParkingRate, expected_version: int):
    if rate.version != expected_version:
        raise HTTPException(
            409, "This rate changed since you opened it. Reload rates and try again."
        )


def record_change(
    db: Session,
    rate: ParkingRate,
    actor: User,
    action: str,
    previous_default_id: UUID | None = None,
):
    db.add(
        ParkingRateChange(
            rate_id=rate.id,
            actor_id=actor.id,
            actor_name=actor.display_name,
            action=action,
            version=rate.version,
            **ParkingRateInput.model_validate(rate).model_dump(),
            previous_default_id=previous_default_id,
        )
    )
