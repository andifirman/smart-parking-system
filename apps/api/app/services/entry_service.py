"""Development-only entry observations. No barrier commands."""

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, lazyload

from apps.api.app.models.auth import User
from apps.api.app.models.membership import Membership
from apps.api.app.models.membership_config import MembershipConfiguration
from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.pricing import ParkingRate
from apps.api.app.models.vehicle import Vehicle
from apps.api.app.models.visit import (
    EntryObservation,
    ParkingVisit,
    VisitEvent,
    VisitState,
)
from apps.api.app.schemas.visit import (
    EntryBenefit,
    EntryMembership,
    EntryRate,
    EntrySimulation,
    EntrySnapshot,
    VisitCommand,
    VisitPublic,
)
from apps.api.app.services.membership_service import JAKARTA, is_eligible
from apps.api.app.services.review_log import check_hold
from apps.api.app.services.visit_service import apply_command, lock_reference


def _passage_terms(db: Session, visit: ParkingVisit):
    # One PostgreSQL statement fixes the instant and all terms in the same read.
    instant, vehicle_id, rate, member, config = db.execute(
        select(
            func.statement_timestamp(),
            Vehicle.id,
            ParkingRate,
            Membership,
            MembershipConfiguration,
        )
        .select_from(ParkingVisit)
        .outerjoin(Vehicle, Vehicle.plate == ParkingVisit.plate)
        .outerjoin(Membership, Membership.vehicle_id == Vehicle.id)
        .outerjoin(ParkingRate, ParkingRate.is_default.is_(True))
        .outerjoin(MembershipConfiguration, MembershipConfiguration.id == 1)
        .where(ParkingVisit.id == visit.id)
        .options(lazyload(Membership.vehicle))
        .execution_options(populate_existing=True)
    ).one()
    eligible = member is not None and is_eligible(
        member, instant.astimezone(JAKARTA).date()
    )
    if (
        not rate
        or (eligible and not config)
        or (visit.vehicle_id and visit.vehicle_id != vehicle_id)
    ):
        return instant, None
    snapshot = EntrySnapshot(
        rate=EntryRate.model_validate(rate),
        registered_vehicle_id=vehicle_id,
        membership=EntryMembership(
            id=member.id,
            version=member.version,
            start_date=member.start_date,
            expires_on=member.expires_on,
            suspended=member.suspended,
            eligible=eligible,
        )
        if member
        else None,
        benefit=EntryBenefit.model_validate(config) if eligible else None,
    )
    return instant, snapshot.model_dump(mode="json")


def latest_observation(db: Session, visit_id: UUID) -> EntryObservation | None:
    return db.scalar(
        select(EntryObservation)
        .where(EntryObservation.visit_id == visit_id)
        .order_by(EntryObservation.outcome == "timeout")
        .limit(1)
    )


def public_visit(db: Session, visit: ParkingVisit) -> VisitPublic:
    result = VisitPublic.model_validate(visit)
    if visit.state == VisitState.PENDING_ENTRY and (
        pending := latest_observation(db, visit.id)
    ):
        result.entry_review = EntrySimulation.model_validate(pending)
    return result


def simulate_entry(
    db: Session, visit_id: UUID, body: EntrySimulation, actor: User
) -> VisitPublic:
    lock_reference(db, body.request_id)
    visit = db.get(ParkingVisit, visit_id, with_for_update=True)
    attempt = db.get(PlateAttempt, visit.attempt_id) if visit else None
    if not attempt or attempt.actor_id != actor.id:
        raise HTTPException(404, "Entry attempt not found.")
    if (
        attempt.direction != "entry"
        or attempt.lane != visit.lane
        or attempt.plate != visit.plate
        or attempt.status not in ("READY", "VERIFIED")
    ):
        raise HTTPException(409, "Verify the authorized entry attempt.")
    check_hold(db, visit)
    observed = db.get(EntryObservation, body.request_id)
    if observed:
        if (
            observed.visit_id != visit_id
            or observed.actor_id != actor.id
            or EntrySimulation.model_validate(observed) != body
        ):
            raise HTTPException(
                409, "This reference belongs to another entry observation."
            )
    else:
        prior = latest_observation(db, visit_id)
        if (
            visit.state != VisitState.PENDING_ENTRY
            or visit.version != body.expected_version
            or db.get(VisitEvent, body.request_id)
            or (prior and (prior.outcome != "timeout" or body.outcome == "timeout"))
        ):
            raise HTTPException(
                409, "Review the existing entry outcome before continuing."
            )
        if body.outcome == "passed":
            instant, snapshot = _passage_terms(db, visit)
        else:
            instant, snapshot = db.scalar(select(func.statement_timestamp())), None
        if prior and instant < prior.occurred_at:
            raise HTTPException(409, "Check the clock and review entry event order.")
        observed = EntryObservation(
            **body.model_dump(),
            visit_id=visit_id,
            actor_id=actor.id,
            occurred_at=instant,
            snapshot=snapshot,
        )
        db.add(observed)
        # A failed registration or activation must not erase movement evidence.
        db.commit()

    if body.outcome != "timeout":
        apply_observation(db, observed, actor)
        db.commit()
    return public_visit(db, visit)


def apply_observation(db: Session, observed: EntryObservation, actor: User):
    passed = observed.outcome == "passed"
    if passed and observed.snapshot is None:
        raise HTTPException(
            409,
            "Entry terms could not be verified at passage. Admin review required.",
        )
    command = VisitCommand(
        command="confirm_entry" if passed else "cancel_entry",
        visit_id=observed.visit_id,
        request_id=observed.request_id,
        expected_version=observed.expected_version,
        occurred_at=observed.occurred_at,
        entry_snapshot=observed.snapshot,
        reason=None if passed else "Vehicle reversed before crossing (simulation).",
    )
    apply_command(db, command, actor)
