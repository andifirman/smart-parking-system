"""Staff review of retained reads and visits. No lane or payment commands."""

from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from apps.api.app.core.security import Identity, current_identity
from apps.api.app.db.session import get_db, retention_read_lock
from apps.api.app.models.auth import User
from apps.api.app.models.plate_attempt import PlateAttempt, CaptureEvidence
from apps.api.app.models.visit import (
    OPEN_STATES,
    ParkingVisit,
    ReviewEvent,
    VisitEvent,
    VisitState,
)
from apps.api.app.schemas.operations import (
    EvidencePreview,
    ReviewDecision,
    ReviewDetail,
    ReviewResult,
)
from apps.api.app.schemas.visit import VisitCommand
from apps.api.app.services import entry_service, evidence as photos
from apps.api.app.services.auth_service import now
from apps.api.app.services.operations import _locked_attempt
from apps.api.app.services.review_log import record_review, review_condition
from apps.api.app.services.visit_service import apply_command, lock_reference

router = APIRouter(prefix="/api/reviews", tags=["Exception review"])
Scope = Literal["attempt", "visit"]


def _subject(db, scope, subject_id, *, lock=False):
    if scope == "attempt":
        subject = (
            _locked_attempt(db, subject_id)
            if lock
            else db.get(PlateAttempt, subject_id)
        )
    else:
        subject = db.get(ParkingVisit, subject_id, with_for_update=lock)
    if not subject:
        raise HTTPException(404, "Review not found.")
    return subject


def _photo_attempts(db: Session, subject: ParkingVisit | PlateAttempt) -> list[UUID]:
    if isinstance(subject, PlateAttempt):
        return [subject.id]
    # Never infer an image association from plate text or a client-supplied path.
    links = photos.visit_links.c
    ids = db.scalars(
        select(links.attempt_id)
        .where(links.visit_id == subject.id)
        .distinct()
        .order_by(links.attempt_id)
    )
    return list(dict.fromkeys([subject.attempt_id, *ids]))


def _retained(db, subject):
    origins = select(
        func.coalesce(PlateAttempt.capture_origin_id, PlateAttempt.id)
    ).where(PlateAttempt.id.in_(_photo_attempts(db, subject)))
    return db.scalar(
        select(func.count())
        .select_from(CaptureEvidence)
        .where(
            CaptureEvidence.attempt_id.in_(origins),
            CaptureEvidence.expired_at.is_(None),
            CaptureEvidence.checksum.is_not(None),
        )
    )


def _detail(
    db: Session, subject: ParkingVisit | PlateAttempt, actor: User
) -> ReviewDetail:
    history = db.scalars(
        select(ReviewEvent)
        .where(review_condition(subject))
        .order_by(ReviewEvent.id.desc())
        .limit(25)
    ).all()
    last = history[0] if history else None
    held = last and last.outcome == "escalated"
    actions = []
    saved_terms = None
    retained = 0
    if isinstance(subject, PlateAttempt):
        attempt = subject
        state = attempt.status
        evidence = "Plate read"
        evidence_id, instant = attempt.id, attempt.updated_at
        duplicate = next(
            (review for review in history if review.outcome == "duplicate_entry"), None
        )
        if duplicate:
            conflict = db.get(ParkingVisit, duplicate.evidence_id)
            evidence = f"Conflicting visit #{str(conflict.id)[:8]} · {conflict.state}"
        unresolved = (
            last and last.outcome in ("duplicate_entry", "unmatched_exit")
        ) or (state in ("RETRY", "REVIEW", "HELD") and not last)
        if unresolved:
            actions = ["correct", "escalate"]
        elif not history:
            raise HTTPException(404, "No exception for this read.")
    else:
        state = subject.state
        event = db.scalar(
            select(VisitEvent).where(
                VisitEvent.visit_id == subject.id, VisitEvent.version == subject.version
            )
        )
        attempt = db.get(PlateAttempt, subject.attempt_id)
        evidence = event.command if event else "Missing visit event"
        evidence_id = (
            event.request_id
            if event and event.command != "settle_checkout"
            else subject.id
        )
        instant = event.occurred_at if event else None
        if state not in OPEN_STATES:
            retained = _retained(db, subject)
        if state in OPEN_STATES or retained:
            actions = ["escalate"]
        if state == VisitState.PENDING_ENTRY:
            observed = entry_service.latest_observation(db, subject.id)
            if observed:
                evidence_id, instant = observed.request_id, observed.occurred_at
                evidence = "Entry observation · " + observed.outcome
                if observed.outcome == "timeout":
                    actions.append("no_entry")
                elif observed.outcome == "reversed" or observed.snapshot is not None:
                    actions.append("recover")
                    saved_terms = observed.snapshot
                else:
                    evidence += " · Missing original terms"
            else:
                actions.append("no_entry")
        elif event and event.exit_attempt_id:
            attempt = db.get(PlateAttempt, event.exit_attempt_id)
    if held:
        actions = ["release"] if actor.role == "admin" else []
    return ReviewDetail(
        revision=f"{last.id if last else 0}/{state}/{evidence_id}/{instant}/{retained}",
        plate=subject.plate,
        state=state,
        evidence=evidence,
        evidence_id=evidence_id,
        evidence_time=instant,
        attempt=attempt,
        saved_terms=saved_terms,
        actions=actions,
        history=history,
    )


@router.get("/{scope}/{subject_id}")
def review_detail(
    scope: Scope,
    subject_id: UUID,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> ReviewDetail:
    subject = _subject(db, scope, subject_id)
    detail = _detail(db, subject, identity.user)
    if _can_view_images(detail, identity.user, scope):
        detail.photo_attempts = _photo_attempts(db, subject)
    return detail


def _can_view_images(detail: ReviewDetail, actor: User, scope: Scope) -> bool:
    if actor.role == "admin":
        return True
    # Closed reads may share their capture with a later visit under admin hold.
    if scope == "attempt" and not detail.actions:
        return False
    return actor.role == "operator" and not (
        detail.history and detail.history[0].outcome == "escalated"
    )


@router.get("/{scope}/{subject_id}/images/{attempt_id}")
def review_images(
    scope: Scope,
    subject_id: UUID,
    attempt_id: UUID,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> EvidencePreview:
    subject = _subject(db, scope, subject_id, lock=True)
    detail = _detail(db, subject, identity.user)
    if not _can_view_images(detail, identity.user, scope):
        raise HTTPException(403, "Admin review required.")
    if attempt_id not in _photo_attempts(db, subject):
        raise HTTPException(404, "No capture in this review.")
    attempt = db.get(PlateAttempt, attempt_id)
    if not attempt:
        raise HTTPException(404, "No capture in this review.")
    result = photos.preview(db, attempt)
    db.commit()
    return result


@router.post("/{scope}/{subject_id}")
def decide(
    scope: Scope,
    subject_id: UUID,
    body: ReviewDecision,
    identity: Identity = Depends(current_identity),
    db: Session = Depends(get_db),
) -> ReviewResult:
    actor = identity.user
    if scope == "visit":
        retention_read_lock(db)
    if body.action == "release" and actor.role != "admin":
        raise HTTPException(403, "Admin review required.")
    if body.action == "recover":
        # Match the reference-before-visit lock order used by live entry.
        observed = entry_service.latest_observation(db, subject_id)
        if not observed:
            raise HTTPException(409, "No recorded passage to recover.")
        lock_reference(db, observed.request_id)
    subject = _subject(db, scope, subject_id, lock=True)
    detail = _detail(db, subject, actor)
    if detail.revision != body.revision or body.action not in detail.actions:
        raise HTTPException(
            409, "Review changed or action unavailable. Recheck the evidence."
        )

    corrected = None
    before = after = detail.state
    evidence = detail.evidence_id
    if body.action == "escalate":
        outcome, after = "escalated", "ADMIN_HOLD"
    elif body.action == "release":
        before = "ADMIN_HOLD"
        if isinstance(subject, PlateAttempt):
            photos.select_frames(db, subject, subject.plate)
            outcome, after = "dismissed", "CLOSED_READ"
        else:
            outcome = "released"
    elif body.action == "correct":
        # Never edit a read belonging to another operator or reuse its authority.
        if subject.plate == body.plate:
            raise HTTPException(
                409, "Verify a different plate or review the existing conflict."
            )
        photos.select_frames(db, subject, body.plate)
        corrected = PlateAttempt(
            capture_origin_id=(subject.capture_origin_id or subject.id)
            if subject.reads
            else None,
            id=uuid4(),
            actor_id=actor.id,
            direction=subject.direction,
            lane=subject.lane,
            reads=subject.reads,
            status="VERIFIED",
            plate=body.plate,
            source="CORRECTED" if subject.reads else "MANUAL",
        )
        db.add(corrected)
        before, after = subject.plate or detail.state, body.plate
        outcome, evidence = "corrected", corrected.id
    elif body.action == "recover":
        if observed.request_id != detail.evidence_id:
            raise HTTPException(409, "Recheck the latest passage evidence.")
        # Keep the original observer on the movement and the reviewer on this decision.
        entry_service.apply_observation(db, observed, db.get(User, observed.actor_id))
        outcome, after = "recovered", subject.state
    else:
        apply_command(
            db,
            VisitCommand(
                command="cancel_entry",
                visit_id=subject.id,
                expected_version=subject.version,
                request_id=uuid4(),
                occurred_at=now(),
                reason=body.reason,
            ),
            actor,
        )
        outcome, after = "no_entry", subject.state
    event = record_review(
        db, subject, actor, outcome, body.reason, before, after, evidence
    )
    db.flush()
    result = ReviewResult(record=event, corrected=corrected)
    db.commit()
    return result
