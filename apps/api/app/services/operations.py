from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.db.session import retention_read_lock
from apps.api.app.models.auth import User
from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import (
    OPEN_STATES,
    EntryObservation,
    ParkingCheckout,
    ParkingSettlement,
    ParkingVisit,
    VisitEvent,
    VisitState,
)
from apps.api.app.schemas.operations import (
    MAX_READS,
    CancelCheckoutRequest,
    CashConfirmation,
    CashEvidence,
    CashReconciliation,
    CashRequest,
    CashReview,
    CheckoutRequest,
    CheckoutResult,
    CheckoutTarget,
    DepartureSimulation,
    Direction,
    EntryRequest,
    EntryResult,
    ExitRequest,
    ExitResult,
    PlateRead,
    PlateReview,
)
from apps.api.app.schemas.responses import AnprResult
from apps.api.app.schemas.visit import (
    AuthorizeEntry,
    CheckoutCommand,
    DepartureCommand,
    SettlementCommand,
)
from apps.api.app.services.auth_service import now
from apps.api.app.services.evidence import select_frames
from apps.api.app.services.review_log import check_hold, record_review
from apps.api.app.services.vehicle_service import lock_plate
from apps.api.app.services.entry_service import public_visit
from apps.api.app.services.visit_service import (
    TRANSITIONS,
    apply_command,
    lock_reference,
    settled_bill,
)
from parking_vision.recognition.plates import PLATE_PATTERN, normalize_plate_text


def _locked_attempt(db: Session, attempt_id: UUID) -> PlateAttempt | None:
    retention_read_lock(db)
    # Capture, review and admission share a lock even before the row exists.
    db.execute(select(func.pg_advisory_xact_lock(3, func.hashtext(str(attempt_id)))))
    return db.get(PlateAttempt, attempt_id)


def _attempt(
    db: Session,
    attempt_id: UUID,
    actor_id: UUID,
    direction: Direction,
    expected_reads: int,
) -> PlateAttempt:
    attempt = _locked_attempt(db, attempt_id)
    if attempt is None and expected_reads == 0:
        attempt = PlateAttempt(
            id=attempt_id,
            actor_id=actor_id,
            direction=direction,
            lane=f"{direction}-1",
            reads=[],
        )
        db.add(attempt)
    if (
        not attempt
        or attempt.actor_id != actor_id
        or attempt.direction != direction
        or len(attempt.reads) != expected_reads
    ):
        raise HTTPException(409, "This capture no longer matches the current review.")
    return attempt


def _texts(attempt: PlateAttempt) -> set[str]:
    return {
        normalize_plate_text(item["plate_text"])
        for frame in attempt.reads
        for item in frame
        if item["plate_text"]
    }


def record_capture(
    db: Session,
    attempt_id: UUID,
    actor_id: UUID,
    direction: Direction,
    expected_reads: int,
    same_vehicle: bool,
    result: AnprResult,
) -> PlateAttempt:
    attempt = _attempt(db, attempt_id, actor_id, direction, expected_reads)
    if attempt.status:
        check_hold(db, attempt)
    if attempt.status and (attempt.status != "RETRY" or not same_vehicle):
        raise HTTPException(
            409, "Retry only while the same vehicle is present and awaiting a read."
        )
    frame = [PlateRead.model_validate(item).model_dump() for item in result.detections]
    attempt.reads = [*attempt.reads, frame]
    if (
        len(frame) != result.detection_count
        or len(frame) > 1
        or len(_texts(attempt)) > 1
    ):
        attempt.status = "REVIEW"
    elif (
        frame
        and frame[0]["status"] == "ACCEPT"
        and PLATE_PATTERN.fullmatch(frame[0]["plate_text"])
    ):
        attempt.plate = frame[0]["plate_text"]
        attempt.source = "ANPR"
        attempt.status = "READY"
    else:
        attempt.status = "RETRY" if len(attempt.reads) < MAX_READS else "REVIEW"
    return attempt


def review_plate(
    db: Session, attempt_id: UUID, actor: User, body: PlateReview
) -> PlateAttempt:
    attempt = _attempt(db, attempt_id, actor.id, body.direction, body.expected_reads)
    previous = check_hold(db, attempt) if attempt.status else None
    original = attempt.plate
    if attempt.status in ("VERIFIED", "DENIED", "HELD"):
        if attempt.plate != body.plate:
            raise HTTPException(409, "This review has already been resolved.")
        return attempt
    if attempt.status == "READY":
        if db.scalar(
            select(ParkingVisit.id).where(ParkingVisit.attempt_id == attempt.id)
        ):
            raise HTTPException(
                409, "Entry already recorded. Review the existing visit."
            )
        if db.scalar(
            select(VisitEvent.request_id).where(
                VisitEvent.exit_attempt_id == attempt.id
            )
        ):
            raise HTTPException(
                409, "Departure already recorded. Start a new exit review."
            )
        if db.scalar(
            select(ParkingCheckout.id).where(
                or_(
                    ParkingCheckout.exit_attempt_id == attempt.id,
                    ParkingCheckout.cash_attempt_id == attempt.id,
                    ParkingCheckout.cash_report_attempt_id == attempt.id,
                )
            )
        ):
            raise HTTPException(
                409, "Checkout already recorded. Start a new exit review."
            )
    select_frames(db, attempt, body.plate)
    attempt.plate = body.plate
    if body.plate is None:
        attempt.status = "DENIED" if body.direction == "entry" else "HELD"
        attempt.source = None
    else:
        texts = _texts(attempt)
        attempt.status = "VERIFIED"
        attempt.source = (
            "MANUAL" if not texts else "ANPR" if body.plate in texts else "CORRECTED"
        )
    if previous in ("unmatched_exit", "duplicate_entry") and original != attempt.plate:
        record_review(
            db,
            attempt,
            actor,
            "rechecked",
            "Operator reviewed the original plate read.",
            original,
            attempt.plate or attempt.status,
            attempt.id,
        )
    return attempt


def _verified_attempt(
    db: Session, attempt_id: UUID, actor: User, body: EntryRequest | ExitRequest
) -> PlateAttempt:
    attempt = _locked_attempt(db, attempt_id)
    if attempt is None or attempt.actor_id != actor.id:
        raise HTTPException(404, f"{body.direction.title()} attempt not found.")
    if (
        attempt.direction != body.direction
        or attempt.lane != body.lane
        or attempt.plate != body.plate
        or attempt.status not in ("READY", "VERIFIED")
    ):
        raise HTTPException(
            409,
            f"Review the {body.direction} lane and verify the current plate before continuing.",
        )

    check_hold(db, attempt)
    return attempt


def authorize_entry(
    db: Session, attempt_id: UUID, actor: User, body: EntryRequest
) -> EntryResult:
    attempt = _verified_attempt(db, attempt_id, actor, body)
    # Reuse the original server time so the command fingerprint is stable on retry.
    previous = db.get(VisitEvent, body.request_id)
    if not previous:
        lock_reference(db, body.request_id)
        lock_plate(db, attempt.plate)
        conflict = db.scalar(
            select(ParkingVisit)
            .outerjoin(Vehicle, Vehicle.id == ParkingVisit.vehicle_id)
            .where(
                ParkingVisit.state.in_(OPEN_STATES),
                ParkingVisit.attempt_id != attempt.id,
                or_(
                    ParkingVisit.plate == attempt.plate, Vehicle.plate == attempt.plate
                ),
            )
        )
        if conflict:
            if check_hold(db, attempt) != "duplicate_entry":
                record_review(
                    db,
                    attempt,
                    actor,
                    "duplicate_entry",
                    "An open visit already reserves this vehicle.",
                    attempt.plate,
                    "HELD",
                    conflict.id,
                )
                db.commit()
            raise HTTPException(
                409, "Review the existing parking visit before continuing."
            )
    command = AuthorizeEntry(
        attempt_id=attempt.id,
        request_id=body.request_id,
        occurred_at=previous.occurred_at if previous else now(),
        lane=attempt.lane,
        plate=attempt.plate,
    )
    event = apply_command(db, command, actor)
    visit = db.get(ParkingVisit, event.visit_id)
    if not previous and check_hold(db, attempt) == "duplicate_entry":
        record_review(
            db,
            attempt,
            actor,
            "rechecked",
            "Entry checks passed after the conflict cleared.",
            "HELD",
            visit.state,
            visit.id,
        )
    result = EntryResult(
        **body.model_dump(),
        attempt_id=visit.attempt_id,
        visit_id=visit.id,
        state=event.state,
        version=event.version,
        entry_pricing=visit.entry_pricing,
        opening_authorized=False,
        simulation_enabled=not get_settings().production,
    )
    db.commit()
    result.opening_authorized = previous is None
    return result


def match_exit(
    db: Session, attempt_id: UUID, actor: User, body: ExitRequest
) -> ExitResult:
    attempt = _verified_attempt(db, attempt_id, actor, body)
    result = _match_exit(db, attempt)
    last = check_hold(db, attempt)
    if result.action in ("unmatched", "ambiguous") and last != "unmatched_exit":
        record_review(
            db,
            attempt,
            actor,
            "unmatched_exit",
            "No unique open visit matches the exit read.",
            attempt.plate,
            "HELD",
            attempt.id,
        )
        db.commit()
    elif last == "unmatched_exit" and result.action in (
        "checkout",
        "resume_checkout",
        "verify_settlement",
    ):
        record_review(
            db,
            attempt,
            actor,
            "rechecked",
            "Verified a matching open visit.",
            "HELD",
            result.visit.state,
            result.visit.id,
        )
        db.commit()
    return result


def _match_exit(db: Session, attempt: PlateAttempt) -> ExitResult:
    # Read the historical plate and live registration together. Either can
    # reveal a conflict after a registered plate correction.
    matches = db.execute(
        select(ParkingVisit, Vehicle, PlateAttempt, VisitEvent, ParkingCheckout)
        .select_from(ParkingVisit)
        .outerjoin(Vehicle, Vehicle.id == ParkingVisit.vehicle_id)
        .outerjoin(PlateAttempt, PlateAttempt.id == ParkingVisit.attempt_id)
        .outerjoin(
            VisitEvent,
            and_(
                VisitEvent.visit_id == ParkingVisit.id,
                VisitEvent.version == ParkingVisit.version,
            ),
        )
        .outerjoin(ParkingCheckout, ParkingCheckout.id == VisitEvent.request_id)
        .where(
            ParkingVisit.state.in_(OPEN_STATES),
            or_(ParkingVisit.plate == attempt.plate, Vehicle.plate == attempt.plate),
        )
    ).all()
    if not matches:
        return ExitResult(action="unmatched")
    if len(matches) != 1:
        return ExitResult(action="ambiguous")

    visit, vehicle, entry, event, checkout = matches[0]
    if visit.entered_at and visit.entered_at > attempt.created_at:
        # A replayed exit read cannot identify a later stay by the same vehicle.
        return ExitResult(action="unmatched")

    details = dict(
        visit=public_visit(db, visit),
        registered_plate=vehicle.plate if vehicle else None,
        customer_name=vehicle.customer_name if vehicle else None,
        entry_attempt=entry,
    )
    if (
        visit.plate != attempt.plate
        or (vehicle and vehicle.plate != attempt.plate)
        or (
            entry
            and (
                entry.direction != "entry"
                or entry.plate != visit.plate
                or entry.lane != visit.lane
            )
        )
    ):
        return ExitResult(action="ambiguous", **details)
    check_hold(db, visit)
    if visit.state == VisitState.PENDING_ENTRY:
        return ExitResult(action="recover_entry", **details)
    if (
        not vehicle
        or not event
        or event.state != visit.state
        or TRANSITIONS.get(event.command) != (event.previous_state, visit.state)
    ):
        return ExitResult(action="review_history", **details)
    if visit.state == VisitState.AWAITING_DEPARTURE:
        paid = settled_bill(db, visit, event)
        if not paid:
            return ExitResult(action="review_history", **details)
        receipt, checkout = paid
        return ExitResult(
            action="verify_settlement",
            simulation_enabled=not get_settings().production,
            event=event,
            checkout=checkout,
            receipt=receipt,
            **details,
        )
    if visit.state == VisitState.CHECKOUT_PENDING:
        if (
            not checkout
            or checkout.visit_id != visit.id
            or checkout.status not in ("unpaid", "payment_pending")
        ):
            return ExitResult(action="review_history", **details)
        return ExitResult(
            action="resume_checkout",
            event=event,
            checkout=checkout,
            can_cancel=checkout.can_cancel,
            cash_status=checkout.cash_status if checkout.cash_reference else None,
            cash_reference=checkout.cash_reference
            if checkout.cash_attempt_id == attempt.id
            and checkout.cash_report_attempt_id in (None, attempt.id)
            else None,
            **details,
        )
    if not visit.entry_snapshot:
        return ExitResult(action="review_history", **details)
    return ExitResult(action="checkout", **details)


def _locked_exit(
    db: Session, attempt: PlateAttempt, body: CheckoutTarget, action: str
) -> ExitResult:
    visit = db.get(ParkingVisit, body.visit_id, with_for_update=True)
    if not visit or visit.version != body.expected_version or not visit.vehicle_id:
        raise HTTPException(409, "Visit changed. Recheck the current visit.")
    check_hold(db, visit)
    # Keep registration stable between matching and the visit write.
    db.get(Vehicle, visit.vehicle_id, with_for_update=True)
    match = _match_exit(db, attempt)
    if match.action != action or not match.visit or match.visit.id != visit.id:
        raise HTTPException(409, "Verify the current exit match before continuing.")
    return match


def simulate_departure(
    db: Session, attempt_id: UUID, actor: User, body: DepartureSimulation
) -> ExitResult:
    if get_settings().production:
        raise HTTPException(404, "Not found")
    attempt = _verified_attempt(db, attempt_id, actor, body)
    lock_reference(db, body.request_id)
    previous = db.get(VisitEvent, body.request_id)
    if not previous:
        _locked_exit(db, attempt, body, "verify_settlement")
    command = DepartureCommand(
        command="confirm_departure"
        if body.outcome == "passed"
        else f"exit_{body.outcome}",
        request_id=body.request_id,
        visit_id=body.visit_id,
        expected_version=body.expected_version,
        occurred_at=previous.occurred_at if previous else now(),
        exit_attempt_id=attempt.id,
        settlement_id=body.settlement_id,
        plate=body.plate,
        reason=f"Exit simulation: {body.outcome}",
    )
    event = apply_command(db, command, actor)
    # On replay report the original visit's current state, even after re-entry.
    visit = db.get(
        ParkingVisit, event.visit_id, with_for_update=True, populate_existing=True
    )
    db.expire(event)
    if visit.state == VisitState.COMPLETED:
        paid = settled_bill(db, visit)
        if not paid:
            raise HTTPException(409, "Missing settlement history. Request review.")
        receipt, checkout = paid
        result = ExitResult(
            action="completed",
            visit=public_visit(db, visit),
            entry_attempt=db.get(PlateAttempt, visit.attempt_id),
            receipt=receipt,
            checkout=checkout,
        )
    else:
        result = _match_exit(db, attempt)
    db.commit()
    return result


def cash_review(db: Session, checkout_id: UUID | None) -> CashReview:
    if checkout_id:
        checkout = db.get(ParkingCheckout, checkout_id)
        if not checkout:
            raise HTTPException(404, "Checkout not found.")
        if checkout.status == "settled" and not db.scalar(
            select(ParkingSettlement.request_id).where(
                ParkingSettlement.checkout_id == checkout_id
            )
        ):
            raise HTTPException(409, "Missing settlement history. Request review.")
        if checkout.status in ("settled", "cancelled"):
            return CashReview(status=checkout.status)
        return CashReview(status=checkout.cash_status or "clear")

    pending = select(ParkingCheckout.id).where(
        ParkingCheckout.status == "payment_pending"
    )
    return CashReview(
        status="reserved" if db.scalar(pending.exists().select()) else "clear"
    )


def reserve_cash(
    db: Session, attempt_id: UUID, actor: User, body: CashRequest
) -> CashRequest:
    attempt = _verified_attempt(db, attempt_id, actor, body)
    lock_reference(db, body.request_id, cash=True)
    match = _locked_exit(db, attempt, body, "resume_checkout")
    if (
        not match.checkout
        or match.checkout.id != body.checkout_id
        or match.checkout.payable_rupiah != body.amount_rupiah
        or db.get(VisitEvent, body.request_id)
        or db.get(EntryObservation, body.request_id)
    ):
        raise HTTPException(409, "Check the amount, checkout and payment reference.")
    checkout = db.get(
        ParkingCheckout, body.checkout_id, with_for_update=True, populate_existing=True
    )
    if checkout.status == "payment_pending":
        if (
            checkout.cash_reference == body.request_id
            and checkout.cash_attempt_id == attempt.id
        ):
            return body
        raise HTTPException(
            409, "Cash collection already in progress. Do not collect again."
        )
    if not checkout.can_cancel or db.scalar(
        select(ParkingCheckout.id).where(
            ParkingCheckout.cash_reference == body.request_id
        )
    ):
        raise HTTPException(409, "Review this checkout and payment reference.")
    checkout.cash_reference = body.request_id
    checkout.cash_attempt_id = attempt.id
    checkout.status = "payment_pending"
    db.commit()
    return body


def _report_cash(
    db: Session, attempt: PlateAttempt, body: CashConfirmation | CashReconciliation
) -> UUID:
    if isinstance(body, CashReconciliation):
        # Resolve the reference on the server after handover.
        reference = db.scalar(
            select(ParkingCheckout.cash_reference).where(
                ParkingCheckout.id == body.checkout_id,
                ParkingCheckout.visit_id == body.visit_id,
            )
        )
        if not reference:
            raise HTTPException(409, "No cash reservation to reconcile.")
    else:
        reference = body.request_id

    lock_reference(db, reference, cash=True)
    if db.get(VisitEvent, reference):
        # apply_command verifies the original actor and payload on replay.
        return reference

    match = _locked_exit(db, attempt, body, "resume_checkout")
    if (
        not match.checkout
        or match.checkout.id != body.checkout_id
        or match.checkout.payable_rupiah != body.amount_rupiah
        or not match.cash_status
        or (isinstance(body, CashConfirmation) and match.cash_reference != reference)
        or (isinstance(body, CashReconciliation) and match.cash_reference)
    ):
        raise HTTPException(409, "Verify the original cash collection and full amount.")

    if match.cash_status == "reserved":
        checkout = db.get(ParkingCheckout, body.checkout_id, with_for_update=True)
        checkout.cash_reported_at = now()
        if checkout.cash_reported_at < checkout.confirmed_at:
            raise HTTPException(409, "Check the clock before reporting cash.")
        checkout.cash_report_attempt_id = attempt.id
        # A failed settlement must not erase the report of cash in hand.
        db.commit()
    return reference


def record_checkout(
    db: Session,
    attempt_id: UUID,
    actor: User,
    body: CheckoutRequest | CashConfirmation | CashReconciliation,
) -> CheckoutResult:
    attempt = _verified_attempt(db, attempt_id, actor, body)
    cancel = isinstance(body, CancelCheckoutRequest)
    reconcile = isinstance(body, CashReconciliation)
    cash = isinstance(body, CashEvidence)
    if cash:
        reference = _report_cash(db, attempt, body)
        # A report commit releases the attempt, reference and visit locks.
        attempt = _verified_attempt(db, attempt_id, actor, body)
    else:
        reference = body.request_id
    lock_reference(db, reference, cash=cash)
    previous = db.get(VisitEvent, reference)
    if not previous:
        _locked_exit(
            db, attempt, body, "resume_checkout" if body.checkout_id else "checkout"
        )

    common = dict(
        request_id=reference,
        visit_id=body.visit_id,
        expected_version=body.expected_version,
        exit_attempt_id=attempt.id,
        occurred_at=previous.occurred_at if previous else now(),
    )
    # Pre-settlement releases can have a frozen Rp0 checkout awaiting confirmation.
    if body.checkout_id and not cancel:
        command = SettlementCommand(
            **common,
            checkout_id=body.checkout_id,
            amount_rupiah=body.amount_rupiah if cash else 0,
            cash_received=cash,
            reason=body.reason if reconcile else None,
        )
    else:
        command = CheckoutCommand(
            **common,
            command="cancel_checkout" if cancel else "confirm_checkout",
            plate=body.plate,
            reason=body.reason if cancel else None,
            checkout_id=body.checkout_id,
        )
    event = apply_command(db, command, actor)
    checkout = db.get(ParkingCheckout, body.checkout_id or event.request_id)
    if not checkout:
        raise HTTPException(409, "Missing checkout history. Request review.")

    if event.command == "confirm_checkout" and checkout.payable_rupiah == 0:
        if previous:
            event = db.scalar(
                select(VisitEvent)
                .join(ParkingSettlement)
                .where(ParkingSettlement.checkout_id == checkout.id)
            )
            if not event:
                raise HTTPException(409, "Missing settlement history. Request review.")
        else:
            event = apply_command(
                db,
                SettlementCommand(
                    request_id=uuid4(),
                    visit_id=event.visit_id,
                    expected_version=event.version,
                    occurred_at=event.occurred_at,
                    exit_attempt_id=attempt.id,
                    checkout_id=checkout.id,
                    amount_rupiah=0,
                    cash_received=False,
                ),
                actor,
            )
    receipt = None
    if event.command == "settle_checkout":
        receipt = db.get(ParkingSettlement, event.request_id)
        if not receipt or receipt.checkout_id != checkout.id:
            raise HTTPException(409, "Missing settlement history. Request review.")
    result = CheckoutResult(
        state=event.state, version=event.version, checkout=checkout, receipt=receipt
    )
    db.commit()
    result.opening_authorized = (
        receipt is not None and previous is None and not reconcile
    )
    return result
