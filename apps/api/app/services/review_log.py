from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.models.auth import User
from apps.api.app.models.plate_attempt import PlateAttempt
from apps.api.app.models.visit import ParkingVisit, ReviewEvent


def review_condition(subject):
    if isinstance(subject, ParkingVisit):
        return ReviewEvent.visit_id == subject.id
    return ReviewEvent.attempt_id == subject.id


def latest_outcome(condition):
    return (
        select(ReviewEvent.outcome)
        .where(condition)
        .order_by(ReviewEvent.id.desc())
        .limit(1)
        .scalar_subquery()
    )


def check_hold(db: Session, subject: ParkingVisit | PlateAttempt):
    outcome = db.scalar(select(latest_outcome(review_condition(subject))))
    if outcome == "escalated":
        raise HTTPException(
            409, "On hold for admin review. Check the exceptions queue."
        )
    if isinstance(subject, PlateAttempt) and outcome in ("corrected", "dismissed"):
        raise HTTPException(409, "This read is closed. Verify a fresh plate.")
    return outcome


def record_review(
    db: Session,
    subject: ParkingVisit | PlateAttempt,
    actor: User,
    outcome: str,
    reason: str,
    before: str,
    after: str,
    evidence_id: UUID,
):
    event = ReviewEvent(
        visit_id=subject.id if isinstance(subject, ParkingVisit) else None,
        attempt_id=subject.id if isinstance(subject, PlateAttempt) else None,
        evidence_id=evidence_id,
        actor_id=actor.id,
        actor_name=actor.display_name,
        reason=reason,
        before=before,
        after=after,
        outcome=outcome,
    )
    db.add(event)
    return event
