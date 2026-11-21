from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import (
    Identity,
    admin_reader,
    admin_writer,
    current_identity,
)
from apps.api.app.db.session import get_db
from apps.api.app.routers.membership_config import router as membership_router
from apps.api.app.models.pricing import ParkingRate, ParkingRateChange
from apps.api.app.schemas.pricing import (
    DefaultRateInput,
    ParkingRateChangePage,
    ParkingRateInput,
    ParkingRatePage,
    ParkingRatePublic,
    ParkingRateUpdate,
)
from apps.api.app.services import pricing_service as service

router = APIRouter(prefix="/api/pricing", tags=["Parking pricing"])
router.include_router(membership_router)


@router.get("", response_model=ParkingRatePage)
def list_rates(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(admin_reader),
    db: Session = Depends(get_db),
):
    items = db.scalars(
        select(ParkingRate)
        .order_by(ParkingRate.created_at.desc(), ParkingRate.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return {
        "items": items,
        "default_rate": service.current_default(db),
        "total": db.scalar(select(func.count()).select_from(ParkingRate)),
        "offset": offset,
        "limit": limit,
    }


@router.post("", response_model=ParkingRatePublic, status_code=201)
def create_rate(
    body: ParkingRateInput,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    rate = ParkingRate(**body.model_dump(), updated_by=identity.user.id)
    db.add(rate)
    db.flush()
    service.record_change(db, rate, identity.user, "created")
    result = ParkingRatePublic.model_validate(rate)
    db.commit()
    return result


@router.get("/default", response_model=ParkingRatePublic)
def default_rate(
    _identity: Identity = Depends(current_identity), db: Session = Depends(get_db)
):
    return service.current_default(db, required=True)


@router.put("/default", response_model=ParkingRatePublic)
def select_default(
    body: DefaultRateInput,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    rate = service.find_rate(db, body.rate_id)
    service.check_version(rate, body.expected_version)
    current = service.current_default(db)
    if (current.id if current else None) != body.expected_default_id:
        raise HTTPException(
            409, "The default rate changed. Reload rates and try again."
        )
    if current is None or current.id != rate.id:
        if current:
            current.is_default = False
            db.flush()
        rate.is_default = True
        service.record_change(
            db, rate, identity.user, "default_selected", current.id if current else None
        )
    db.flush()
    result = ParkingRatePublic.model_validate(rate)
    db.commit()
    return result


@router.put("/{rate_id}", response_model=ParkingRatePublic)
def update_rate(
    rate_id: UUID,
    body: ParkingRateUpdate,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    rate = service.find_rate(db, rate_id)
    service.check_version(rate, body.expected_version)
    terms = body.model_dump(exclude={"expected_version"})
    if terms != ParkingRateInput.model_validate(rate).model_dump():
        for field, value in terms.items():
            setattr(rate, field, value)
        rate.version += 1
        rate.updated_by = identity.user.id
        db.flush()
        service.record_change(db, rate, identity.user, "updated")
    result = ParkingRatePublic.model_validate(rate)
    db.commit()
    return result


@router.get("/{rate_id}/changes", response_model=ParkingRateChangePage)
def rate_changes(
    rate_id: UUID,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(admin_reader),
    db: Session = Depends(get_db),
):
    service.find_rate(db, rate_id)
    query = select(ParkingRateChange).where(ParkingRateChange.rate_id == rate_id)
    return {
        "items": db.scalars(
            query.order_by(ParkingRateChange.created_at.desc(), ParkingRateChange.id)
            .offset(offset)
            .limit(limit)
        ).all(),
        "total": db.scalar(select(func.count()).select_from(query.subquery())),
        "offset": offset,
        "limit": limit,
    }
