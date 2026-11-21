from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import Identity, account_writer, current_identity
from apps.api.app.db.session import get_db
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from apps.api.app.schemas.vehicle import (
    VehicleChangePage,
    VehicleInput,
    VehiclePage,
    VehiclePublic,
    VehicleUpdate,
)
from apps.api.app.services import vehicle_service as service
from parking_vision.recognition.plates import normalize_plate_text

router = APIRouter(prefix="/api/vehicles", tags=["Vehicles"])


@router.get("", response_model=VehiclePage)
def list_vehicles(
    q: str = Query(default="", max_length=100),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    query = select(Vehicle)
    if q.strip():
        # contains(autoescape=True) treats user wildcards as literal characters.
        plate = normalize_plate_text(q)
        filters = [Vehicle.customer_name.icontains(q.strip(), autoescape=True)]
        if plate:
            filters.append(Vehicle.plate.contains(plate, autoescape=True))
        query = query.where(or_(*filters))
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(
        query.order_by(Vehicle.created_at.desc(), Vehicle.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return {"items": items, "total": total, "offset": offset, "limit": limit}


@router.post("", response_model=VehiclePublic, status_code=201)
def create_vehicle(
    body: VehicleInput,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    vehicle = service.register_vehicle(db, body, identity.user)
    db.flush()
    result = VehiclePublic.model_validate(vehicle)
    db.commit()
    return result


@router.get("/{vehicle_id}", response_model=VehiclePublic)
def get_vehicle(
    vehicle_id: UUID,
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    return service.find_vehicle(db, vehicle_id)


@router.patch("/{vehicle_id}", response_model=VehiclePublic)
def edit_vehicle(
    vehicle_id: UUID,
    body: VehicleUpdate,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    vehicle = service.update_vehicle(
        db, service.find_vehicle(db, vehicle_id), body, identity.user
    )
    db.flush()
    result = VehiclePublic.model_validate(vehicle)
    db.commit()
    return result


@router.get("/{vehicle_id}/changes", response_model=VehicleChangePage)
def vehicle_changes(
    vehicle_id: UUID,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    _identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
):
    service.find_vehicle(db, vehicle_id)
    query = select(VehicleChange).where(VehicleChange.vehicle_id == vehicle_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    items = db.scalars(
        query.order_by(VehicleChange.created_at.desc(), VehicleChange.id)
        .offset(offset)
        .limit(limit)
    ).all()
    return {"items": items, "total": total, "offset": offset, "limit": limit}
