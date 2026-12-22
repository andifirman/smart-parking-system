from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Date, func, or_, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import (
    Identity,
    account_writer,
    admin_writer,
    current_identity,
)
from apps.api.app.db.session import get_db
from apps.api.app.models.membership import (
    Membership,
    MembershipPayment,
    MembershipStatusChange,
)
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.schemas.membership import (
    MembershipEnrollment,
    MembershipLookup,
    MembershipPage,
    MembershipPaymentPage,
    MembershipPaymentPublic,
    MembershipPublic,
    MembershipRenewal,
    MembershipStatusChanges,
    MembershipStatusInput,
)
from apps.api.app.schemas.vehicle import VehicleInput
from apps.api.app.services import membership_service as service
from parking_vision.recognition.plates import normalize_plate_text

router = APIRouter(prefix="/api/memberships", tags=["Memberships"])


@router.get("", response_model=MembershipPage)
def list_memberships(
    q: str = Query(default="", max_length=100),
    status: Literal["all", "active", "expired", "suspended"] = "all",
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    day = service.today()
    query = select(Membership).join(Vehicle)
    if q.strip():
        filters = [Vehicle.customer_name.icontains(q.strip(), autoescape=True)]
        plate = normalize_plate_text(q)
        if plate:
            filters.append(Vehicle.plate.contains(plate, autoescape=True))
        query = query.where(or_(*filters))
    if status == "suspended":
        query = query.where(Membership.suspended.is_(True))
    elif status == "active":
        query = query.where(
            Membership.suspended.is_(False),
            Membership.start_date <= day,
            Membership.expires_on >= day,
        )
    elif status == "expired":
        query = query.where(
            Membership.suspended.is_(False), Membership.expires_on < day
        )
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    members = db.scalars(
        query.order_by(Membership.created_at.desc(), Membership.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return {
        "items": [service.public_membership(member, day) for member in members],
        "total": total,
        "offset": offset,
        "limit": limit,
    }


@router.get("/lookup", response_model=MembershipLookup)
def lookup_plate(
    plate: str = Query(min_length=1, max_length=32),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    try:
        normalized = VehicleInput.clean_plate(plate)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    vehicle = db.scalar(select(Vehicle).where(Vehicle.plate == normalized))
    return service.lookup(db, vehicle, normalized)


@router.post("", response_model=MembershipPaymentPublic)
def enroll(
    body: MembershipEnrollment,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    payment = service.enroll(db, body, identity.user)
    result = MembershipPaymentPublic.model_validate(payment)
    db.commit()
    return result


@router.get("/{member_id}", response_model=MembershipLookup)
def membership_details(
    member_id: UUID,
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    vehicle = service.find_membership(db, member_id).vehicle
    return service.lookup(db, vehicle, vehicle.plate)


@router.post("/{member_id}/renew", response_model=MembershipPaymentPublic)
def renew(
    member_id: UUID,
    body: MembershipRenewal,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    payment = service.renew(db, member_id, body, identity.user)
    result = MembershipPaymentPublic.model_validate(payment)
    db.commit()
    return result


@router.patch("/{member_id}/status", response_model=MembershipPublic)
def status_change(
    member_id: UUID,
    body: MembershipStatusInput,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    member = service.change_status(
        db, service.find_membership(db, member_id), body, identity.user
    )
    result = service.public_membership(member, service.today())
    db.commit()
    return result


@router.get("/{member_id}/payments", response_model=MembershipPaymentPage)
def payment_history(
    member_id: UUID,
    from_date: date | None = None,
    to_date: date | None = None,
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    service.find_membership(db, member_id)
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, "Payment start date must not be after end date.")
    query = select(MembershipPayment).where(
        MembershipPayment.membership_id == member_id
    )
    payment_day = func.timezone("Asia/Jakarta", MembershipPayment.paid_at).cast(Date)
    if from_date:
        query = query.where(payment_day >= from_date)
    if to_date:
        query = query.where(payment_day <= to_date)
    return {
        "items": db.scalars(
            query.order_by(MembershipPayment.paid_at.desc(), MembershipPayment.id)
            .offset(offset)
            .limit(limit)
        ).all(),
        "total": db.scalar(select(func.count()).select_from(query.subquery())),
        "offset": offset,
        "limit": limit,
    }


@router.get("/{member_id}/changes", response_model=MembershipStatusChanges)
def status_history(
    member_id: UUID,
    offset: int = Query(default=0, ge=0, le=2_147_483_647),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    service.find_membership(db, member_id)
    query = select(MembershipStatusChange).where(
        MembershipStatusChange.membership_id == member_id
    )
    return {
        "items": db.scalars(
            query.order_by(MembershipStatusChange.version.desc())
            .offset(offset)
            .limit(limit)
        ).all(),
        "total": db.scalar(select(func.count()).select_from(query.subquery())),
        "offset": offset,
        "limit": limit,
    }
