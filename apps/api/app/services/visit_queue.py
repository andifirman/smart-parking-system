"""Read-only operator queue. No payment references or opening permissions."""

from sqlalchemy import String, and_, case, func, literal, or_, select, true
from sqlalchemy.orm import Session, aliased

from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import (
    OPEN_STATES,
    EntryObservation,
    ParkingCheckout,
    ParkingSettlement,
    ParkingVisit,
    ReviewEvent,
    VisitEvent,
    VisitState,
)
from apps.api.app.schemas.visit import VisitQueue, VisitView
from apps.api.app.services.review_log import latest_outcome


def list_visits(db: Session, view: VisitView, offset: int, limit: int) -> VisitQueue:
    state = ParkingVisit.state
    pending = state == VisitState.PENDING_ENTRY
    inside = state.in_(OPEN_STATES) & ~pending
    filters = {
        "open": state.in_(OPEN_STATES),
        "pending": pending,
        "inside": inside,
        "checkout": state == VisitState.CHECKOUT_PENDING,
        "departure": state == VisitState.AWAITING_DEPARTURE,
        "exceptions": state.in_(OPEN_STATES),
        "reviewed": False,
        "history": state.not_in(OPEN_STATES),
    }
    # A recorded movement supersedes a timeout even if activation failed.
    observation = (
        select(EntryObservation.request_id)
        .where(EntryObservation.visit_id == ParkingVisit.id)
        .order_by(EntryObservation.outcome == "timeout")
        .limit(1)
        .correlate(ParkingVisit)
        .scalar_subquery()
    )
    checkout = ParkingCheckout
    receipt = ParkingSettlement
    exit_read = aliased(PlateAttempt)
    issue = _visit_issue(inside)
    rows = (
        select(
            ParkingVisit.id,
            state.cast(String).label("state"),
            ParkingVisit.plate,
            func.coalesce(exit_read.lane, ParkingVisit.lane).label("lane"),
            PlateAttempt.source.label("entry_source"),
            literal("visit").label("scope"),
            exit_read.source.label("exit_source"),
            func.greatest(
                VisitEvent.occurred_at,
                EntryObservation.occurred_at,
                checkout.cash_reported_at,
            ).label("updated_at"),
            ParkingVisit.entered_at,
            ParkingVisit.departed_at,
            checkout.payable_rupiah.label("amount_rupiah"),
            receipt.method.label("settlement"),
            receipt.settled_at,
            issue.label("issue"),
            func.coalesce(VisitEvent.command == "exit_opened", False).label(
                "barrier_opened"
            ),
        )
        .select_from(ParkingVisit)
        .outerjoin(
            VisitEvent,
            and_(
                VisitEvent.visit_id == ParkingVisit.id,
                VisitEvent.version == ParkingVisit.version,
            ),
        )
        .outerjoin(PlateAttempt, PlateAttempt.id == ParkingVisit.attempt_id)
        .outerjoin(Vehicle, Vehicle.id == ParkingVisit.vehicle_id)
        .outerjoin(
            EntryObservation, and_(pending, EntryObservation.request_id == observation)
        )
        .outerjoin(
            checkout,
            and_(
                checkout.visit_id == ParkingVisit.id, checkout.cancellation_id.is_(None)
            ),
        )
        .outerjoin(
            receipt,
            and_(
                receipt.visit_id == ParkingVisit.id, receipt.checkout_id == checkout.id
            ),
        )
        .outerjoin(
            exit_read,
            exit_read.id
            == func.coalesce(
                VisitEvent.exit_attempt_id,
                checkout.cash_report_attempt_id,
                checkout.cash_attempt_id,
                checkout.exit_attempt_id,
            ),
        )
        .where(filters[view])
    )
    if view in ("exceptions", "reviewed"):
        # Unidentified vehicles may have no visit. Never infer one from OCR candidates.
        latest_id = (
            select(func.max(ReviewEvent.id))
            .where(ReviewEvent.attempt_id == PlateAttempt.id)
            .correlate(PlateAttempt)
            .scalar_subquery()
        )
        last = ReviewEvent.outcome
        fields = {
            "plate": PlateAttempt.plate,
            "id": PlateAttempt.id,
            "scope": literal("attempt"),
            "entry_source": case(
                (PlateAttempt.direction == "entry", PlateAttempt.source)
            ),
            "exit_source": case(
                (PlateAttempt.direction == "exit", PlateAttempt.source)
            ),
            "state": PlateAttempt.status,
            "lane": PlateAttempt.lane,
            "updated_at": func.greatest(
                ReviewEvent.recorded_at, PlateAttempt.updated_at
            ),
            "issue": case(
                (last.in_(("duplicate_entry", "unmatched_exit", "escalated")), last),
                else_="identity",
            ),
            "barrier_opened": literal(False),
        }
        if view == "reviewed":
            fields.update(state=literal("REVIEWED"), issue=None)
            condition = last.in_(("rechecked", "corrected", "dismissed"))
        else:
            condition = or_(
                last.in_(("duplicate_entry", "unmatched_exit", "escalated")),
                and_(
                    PlateAttempt.status.in_(("HELD", "REVIEW", "RETRY")), last.is_(None)
                ),
            )
        attempts = (
            select(*(fields.get(key) for key in rows.selected_columns.keys()))
            .select_from(PlateAttempt)
            .outerjoin(ReviewEvent, ReviewEvent.id == latest_id)
            .where(condition)
        )
        rows = rows.where(issue.is_not(None)).union_all(attempts)

    # Keep global occupancy and a bounded page on the same database snapshot.
    counts = (
        select(
            func.count().filter(pending).label("pending_entry"),
            func.count().filter(inside).label("inside"),
        )
        .where(state.in_(OPEN_STATES))
        .subquery()
    )
    entries = rows.subquery()
    page = (
        select(entries)
        .order_by(entries.c.updated_at.desc().nulls_last(), entries.c.id)
        .offset(offset)
        .limit(limit + 1)
        .subquery()
    )
    result = (
        db.execute(
            select(counts, page)
            .outerjoin(page, true())
            .order_by(page.c.updated_at.desc().nulls_last(), page.c.id)
        )
        .mappings()
        .all()
    )
    return VisitQueue(
        pending_entry=result[0].pending_entry,
        inside=result[0].inside,
        items=[row for row in result[:limit] if row.id],
        has_more=len(result) > limit,
    )


def _visit_issue(inside):
    state = ParkingVisit.state
    checkout = ParkingCheckout
    receipt = ParkingSettlement
    return case(
        (state.not_in(OPEN_STATES), None),
        (
            latest_outcome(ReviewEvent.visit_id == ParkingVisit.id) == "escalated",
            "escalated",
        ),
        (
            or_(
                Vehicle.plate != ParkingVisit.plate,
                PlateAttempt.plate != ParkingVisit.plate,
            ),
            "identity",
        ),
        (
            or_(
                VisitEvent.request_id.is_(None),
                VisitEvent.state != state,
                and_(inside, ParkingVisit.entry_snapshot.is_(None)),
                and_(
                    state == VisitState.CHECKOUT_PENDING,
                    or_(
                        checkout.id.is_distinct_from(VisitEvent.request_id),
                        checkout.status == "settled",
                    ),
                ),
                and_(
                    state == VisitState.AWAITING_DEPARTURE,
                    or_(
                        receipt.request_id.is_(None),
                        checkout.status != "settled",
                        receipt.amount_rupiah != checkout.payable_rupiah,
                        receipt.plate != ParkingVisit.plate,
                    ),
                ),
            ),
            "history",
        ),
        (EntryObservation.outcome == "timeout", "entry_timeout"),
        (EntryObservation.request_id.is_not(None), "entry_observed"),
        (
            and_(
                checkout.status == "payment_pending",
                checkout.cash_reported_at.is_not(None),
            ),
            "cash_reported",
        ),
        (checkout.status == "payment_pending", "cash_reserved"),
        (VisitEvent.command.in_(("exit_fault", "exit_timeout")), VisitEvent.command),
    )
