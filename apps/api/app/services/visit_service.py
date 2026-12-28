"""Persist verified parking commands inside the caller's business transaction.

Only domain handlers may issue these commands after checking passage, checkout
or payment evidence. Do not expose a generic state mutation route.
"""

from datetime import timedelta
from hashlib import sha256
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import (
    EntryObservation,
    ParkingCheckout,
    ParkingSettlement,
    ParkingVisit,
    VisitEvent,
    VisitState,
)
from apps.api.app.schemas.vehicle import VehicleInput
from apps.api.app.schemas.visit import (
    AuthorizeEntry,
    CheckoutCommand,
    DepartureCommand,
    EntrySnapshot,
    SettlementCommand,
    VisitCommand,
)
from apps.api.app.services import membership_service
from apps.api.app.services.review_log import check_hold
from apps.api.app.services.membership_config_service import apply_membership_benefit
from apps.api.app.services.pricing_service import (
    calculate_parking_charge,
    current_default,
)
from apps.api.app.services.vehicle_service import lock_plate, register_vehicle

TRANSITIONS = {
    "authorize_entry": (None, VisitState.PENDING_ENTRY),
    "confirm_entry": (VisitState.PENDING_ENTRY, VisitState.ACTIVE),
    "cancel_entry": (VisitState.PENDING_ENTRY, VisitState.CANCELLED),
    "confirm_checkout": (VisitState.ACTIVE, VisitState.CHECKOUT_PENDING),
    "cancel_checkout": (VisitState.CHECKOUT_PENDING, VisitState.ACTIVE),
    "settle_checkout": (VisitState.CHECKOUT_PENDING, VisitState.AWAITING_DEPARTURE),
    "exit_opened": (VisitState.AWAITING_DEPARTURE, VisitState.AWAITING_DEPARTURE),
    "exit_fault": (VisitState.AWAITING_DEPARTURE, VisitState.AWAITING_DEPARTURE),
    "exit_timeout": (VisitState.AWAITING_DEPARTURE, VisitState.AWAITING_DEPARTURE),
    "confirm_departure": (VisitState.AWAITING_DEPARTURE, VisitState.COMPLETED),
}


def _vehicle_for_plate(db: Session, plate: str) -> Vehicle | None:
    lock_plate(db, plate)
    return db.scalar(select(Vehicle).where(Vehicle.plate == plate).with_for_update())


def _entry_pricing(db: Session, vehicle: Vehicle | None) -> str:
    if vehicle is None:
        return "regular"
    details = membership_service.lookup(db, vehicle, vehicle.plate)
    if not details.membership or not details.membership.eligible:
        return "regular"
    if details.benefit is None:
        raise HTTPException(
            409, "Review membership settings. The entry benefit is unavailable."
        )
    return "member"


def _freeze_checkout(visit: ParkingVisit, body: VisitCommand) -> ParkingCheckout:
    if not visit.entry_snapshot:
        raise HTTPException(409, "Entry terms are missing. Review this visit.")
    terms = EntrySnapshot.model_validate(visit.entry_snapshot)
    elapsed = body.occurred_at - visit.entered_at
    regular = calculate_parking_charge(terms.rate, elapsed)
    payable = (
        apply_membership_benefit(regular, terms.benefit) if terms.benefit else regular
    )
    return ParkingCheckout(
        id=body.request_id,
        visit_id=visit.id,
        exit_attempt_id=body.exit_attempt_id
        if isinstance(body, CheckoutCommand)
        else None,
        confirmed_at=body.occurred_at,
        billable_microseconds=elapsed // timedelta(microseconds=1),
        regular_rupiah=regular,
        discount_rupiah=regular - payable,
        payable_rupiah=payable,
    )


def settled_bill(db: Session, visit: ParkingVisit, last: VisitEvent | None = None):
    # Barrier events advance the visit version without replacing the settlement.
    paid = db.execute(
        select(ParkingSettlement, ParkingCheckout)
        .join(ParkingCheckout, ParkingCheckout.id == ParkingSettlement.checkout_id)
        .join(VisitEvent, VisitEvent.request_id == ParkingSettlement.request_id)
        .where(
            ParkingSettlement.visit_id == visit.id,
            ParkingSettlement.plate == visit.plate,
            ParkingCheckout.visit_id == visit.id,
            ParkingCheckout.status == "settled",
            ParkingCheckout.payable_rupiah == ParkingSettlement.amount_rupiah,
            VisitEvent.visit_id == visit.id,
            VisitEvent.command == "settle_checkout",
            VisitEvent.previous_state == VisitState.CHECKOUT_PENDING,
            VisitEvent.state == VisitState.AWAITING_DEPARTURE,
            VisitEvent.version <= visit.version,
        )
    ).one_or_none()
    if (
        paid
        and last
        and last.command == "settle_checkout"
        and last.request_id != paid[0].request_id
    ):
        return None
    return paid


def lock_reference(db: Session, request_id: UUID, *, cash: bool = False):
    # Serialize even the first use of a reference, before a visit exists.
    db.execute(select(func.pg_advisory_xact_lock(2, func.hashtext(str(request_id)))))
    if not cash and db.scalar(
        select(ParkingCheckout.id).where(ParkingCheckout.cash_reference == request_id)
    ):
        raise HTTPException(409, "This reference is reserved for cash collection.")


def apply_command(
    db: Session, body: AuthorizeEntry | VisitCommand, actor: User
) -> VisitEvent:
    if not actor.active or actor.role not in ("admin", "operator"):
        raise HTTPException(403, "Active staff access required.")

    lock_reference(
        db,
        body.request_id,
        cash=isinstance(body, SettlementCommand) and body.cash_received,
    )
    # Keep existing command fingerprints stable for events without a snapshot.
    snapshot = body.entry_snapshot if isinstance(body, VisitCommand) else None
    exclude = set() if snapshot else {"entry_snapshot"}
    fingerprint = sha256(body.model_dump_json(exclude=exclude).encode()).hexdigest()
    previous = db.get(VisitEvent, body.request_id)
    if previous:
        if previous.actor_id != actor.id or previous.request_hash != fingerprint:
            raise HTTPException(
                409, "This reference belongs to another parking command."
            )
        return previous

    observation = db.get(EntryObservation, body.request_id)
    if observation and (
        not isinstance(body, VisitCommand)
        or observation.actor_id != actor.id
        or observation.visit_id != body.visit_id
        or observation.expected_version != body.expected_version
        or observation.snapshot
        != (snapshot.model_dump(mode="json") if snapshot else None)
        or observation.outcome
        != {"confirm_entry": "passed", "cancel_entry": "reversed"}.get(body.command)
        or observation.occurred_at != body.occurred_at
    ):
        raise HTTPException(409, "This reference belongs to another entry observation.")
    before, after = TRANSITIONS[body.command]
    checkout = None
    if body.occurred_at > db.scalar(select(func.clock_timestamp())):
        raise HTTPException(409, "Parking events cannot occur in the future.")
    if isinstance(body, AuthorizeEntry):
        current_default(db, required=True)
        vehicle = _vehicle_for_plate(db, body.plate)
        visit = ParkingVisit(
            attempt_id=body.attempt_id,
            lane=body.lane,
            plate=body.plate,
            vehicle_id=vehicle.id if vehicle else None,
            entry_pricing=_entry_pricing(db, vehicle),
            version=1,
        )
        db.add(visit)
    else:
        visit = db.get(
            ParkingVisit, body.visit_id, with_for_update=True, populate_existing=True
        )
        if visit is None:
            raise HTTPException(404, "Parking visit not found.")
        check_hold(db, visit)
        if visit.state != before or visit.version != body.expected_version:
            raise HTTPException(409, "Invalid transition or outdated parking visit.")
        last = db.scalar(
            select(VisitEvent).where(
                VisitEvent.visit_id == visit.id, VisitEvent.version == visit.version
            )
        )
        if last is None or body.occurred_at < last.occurred_at:
            raise HTTPException(409, "Check parking event order before continuing.")
        if (
            before == VisitState.PENDING_ENTRY
            and not observation
            and db.scalar(
                select(EntryObservation.request_id).where(
                    EntryObservation.visit_id == visit.id,
                    EntryObservation.outcome != "timeout",
                )
            )
        ):
            raise HTTPException(409, "Review the recorded entry outcome.")
        if body.command == "confirm_entry":
            vehicle = _vehicle_for_plate(db, visit.plate)
            vehicle_id = vehicle.id if vehicle else None
            if vehicle_id != snapshot.registered_vehicle_id or (
                visit.vehicle_id and visit.vehicle_id != vehicle_id
            ):
                raise HTTPException(
                    409, "Vehicle identity changed. Verify entry again."
                )
            if not vehicle:
                vehicle = register_vehicle(db, VehicleInput(plate=visit.plate), actor)
            visit.vehicle_id = vehicle.id
            visit.entered_at = body.occurred_at
            visit.entry_snapshot = snapshot.model_dump(mode="json")
        elif body.command == "confirm_checkout":
            checkout = _freeze_checkout(visit, body)
        elif before == VisitState.CHECKOUT_PENDING:
            checkout = db.get(
                ParkingCheckout,
                last.request_id,
                with_for_update=True,
                populate_existing=True,
            )
            if (
                not checkout
                or checkout.visit_id != visit.id
                or checkout.status in ("settled", "cancelled")
                or (
                    isinstance(body, CheckoutCommand)
                    and checkout.id != body.checkout_id
                )
            ):
                raise HTTPException(409, "Checkout changed. Recheck the current visit.")
            if body.command == "cancel_checkout" and not checkout.can_cancel:
                raise HTTPException(
                    409, "Only a verified unpaid checkout can be cancelled."
                )
            if body.command == "settle_checkout":
                if (
                    not isinstance(body, SettlementCommand)
                    or body.checkout_id != checkout.id
                    or body.amount_rupiah != checkout.payable_rupiah
                    or body.cash_received != (checkout.payable_rupiah > 0)
                    or (not body.cash_received and checkout.status != "unpaid")
                ):
                    raise HTTPException(
                        409, "Confirm the exact amount for this checkout."
                    )
                if body.cash_received and (
                    checkout.status != "payment_pending"
                    or checkout.cash_reference != body.request_id
                    or not checkout.cash_reported_at
                    or (
                        not body.reason
                        and (
                            checkout.cash_attempt_id != body.exit_attempt_id
                            or checkout.cash_report_attempt_id != body.exit_attempt_id
                        )
                    )
                ):
                    raise HTTPException(
                        409, "Verify the current cash collection before continuing."
                    )
        elif before == VisitState.AWAITING_DEPARTURE:
            paid = settled_bill(db, visit, last)
            if not paid:
                raise HTTPException(409, "Verify the parking receipt before departure.")
            if isinstance(body, DepartureCommand):
                if (
                    body.settlement_id != paid[0].request_id
                    or body.plate != visit.plate
                ):
                    raise HTTPException(409, "Verify the vehicle and parking receipt.")
                allowed = {
                    "settle_checkout": ("exit_opened", "exit_fault", "exit_timeout"),
                    "exit_opened": ("confirm_departure", "exit_fault", "exit_timeout"),
                    "exit_fault": ("exit_opened", "confirm_departure"),
                    "exit_timeout": ("exit_opened", "confirm_departure"),
                }
                if body.command not in allowed.get(last.command, ()):
                    raise HTTPException(
                        409,
                        "Check the barrier and verify the current vehicle position.",
                    )
            if body.command == "confirm_departure":
                visit.departed_at = body.occurred_at
        visit.version += 1

    visit.state = after
    try:
        db.flush()
    except IntegrityError as error:
        if error.orig.diag.constraint_name in {
            "parking_visits_attempt_id_key",
            "uq_open_visit_plate",
            "uq_open_visit_vehicle",
        }:
            raise HTTPException(
                409, "Review the existing parking visit before continuing."
            ) from error
        raise
    event = VisitEvent(
        request_id=body.request_id,
        request_hash=fingerprint,
        exit_attempt_id=body.exit_attempt_id
        if isinstance(body, DepartureCommand)
        else None,
        visit_id=visit.id,
        version=visit.version,
        command=body.command,
        previous_state=before,
        state=after,
        actor_id=actor.id,
        actor_name=actor.display_name,
        reason=body.reason,
        occurred_at=body.occurred_at,
    )
    db.add(event)
    db.flush()
    if checkout:
        if body.command == "confirm_checkout":
            db.add(checkout)
        elif body.command == "cancel_checkout":
            checkout.status = "cancelled"
            checkout.cancellation_id = event.request_id
        else:
            checkout.status = "settled"
            db.add(
                ParkingSettlement(
                    request_id=event.request_id,
                    visit_id=visit.id,
                    checkout_id=checkout.id,
                    plate=visit.plate,
                    method="CASH" if checkout.payable_rupiah else "NO_PAYMENT_REQUIRED",
                    amount_rupiah=checkout.payable_rupiah,
                    actor_id=actor.id,
                    actor_name=actor.display_name,
                    settled_at=event.occurred_at,
                )
            )
        db.flush()
    return event
