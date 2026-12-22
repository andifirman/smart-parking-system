from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.vehicle import Vehicle, VehicleChange
from apps.api.app.models.visit import OPEN_STATES, ParkingVisit
from apps.api.app.models.membership import Membership
from apps.api.app.schemas.vehicle import VehicleInput, VehicleUpdate


def find_vehicle(db: Session, vehicle_id: UUID) -> Vehicle:
    vehicle = db.get(Vehicle, vehicle_id)
    if vehicle is None:
        raise HTTPException(404, "Vehicle not found.")
    return vehicle


def lock_plate(db: Session, plate: str):
    # Unknown plates have no vehicle row to lock during registration or entry.
    db.execute(select(func.pg_advisory_xact_lock(1, func.hashtext(plate))))


def ensure_plate_available(db: Session, plate: str, except_id: UUID | None = None):
    lock_plate(db, plate)
    query = select(Vehicle.id).where(Vehicle.plate == plate)
    if except_id:
        query = query.where(Vehicle.id != except_id)
    if db.scalar(query):
        raise HTTPException(
            409, "This plate is already registered. Search for its existing record."
        )
    reserved = select(ParkingVisit.id).where(
        ParkingVisit.plate == plate,
        ParkingVisit.state.in_(OPEN_STATES),
        ParkingVisit.vehicle_id.is_distinct_from(except_id),
    )
    if db.scalar(reserved):
        raise HTTPException(409, "An open parking visit reserves this plate.")


def register_vehicle(db: Session, body: VehicleInput, actor: User) -> Vehicle:
    ensure_plate_available(db, body.plate)
    vehicle = Vehicle(
        plate=body.plate,
        customer_name=body.customer_name,
        created_by=actor.id,
        updated_by=actor.id,
    )
    db.add(vehicle)
    db.flush()
    db.add(
        VehicleChange(
            vehicle_id=vehicle.id,
            actor_id=actor.id,
            actor_name=actor.display_name,
            action="registered",
            new_plate=vehicle.plate,
            new_customer_name=vehicle.customer_name,
        )
    )
    return vehicle


def update_vehicle(
    db: Session, vehicle: Vehicle, body: VehicleUpdate, actor: User
) -> Vehicle:
    if vehicle.version != body.expected_version:
        raise HTTPException(
            409, "This vehicle changed since you opened it. Refresh and try again."
        )
    plate = body.plate if "plate" in body.model_fields_set else vehicle.plate
    customer = (
        body.customer_name
        if "customer_name" in body.model_fields_set
        else vehicle.customer_name
    )
    if plate != vehicle.plate:
        if actor.role != "admin":
            raise HTTPException(403, "Only an admin can correct a registered plate.")
        if not body.reason:
            raise HTTPException(400, "Record a reason for correcting the plate.")
        ensure_plate_available(db, plate, vehicle.id)
    if plate == vehicle.plate and customer == vehicle.customer_name:
        return vehicle
    if not customer and db.scalar(
        select(Membership.id).where(Membership.vehicle_id == vehicle.id)
    ):
        raise HTTPException(400, "Membership vehicles require a customer name.")
    db.add(
        VehicleChange(
            vehicle_id=vehicle.id,
            actor_id=actor.id,
            actor_name=actor.display_name,
            action="updated",
            old_plate=vehicle.plate,
            new_plate=plate,
            old_customer_name=vehicle.customer_name,
            new_customer_name=customer,
            reason=body.reason,
        )
    )
    vehicle.plate, vehicle.customer_name = plate, customer
    vehicle.version += 1
    vehicle.updated_by = actor.id
    return vehicle
