"""Server-side expiry of private parking images, independent of visit records."""

import logging
from datetime import timedelta

from anyio import sleep
from sqlalchemy import and_, any_, func, select, text, union_all
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from apps.api.app.models.plate_attempt import (
    CaptureEvidence,
    EvidenceRetentionChange,
    PlateAttempt,
)
from apps.api.app.models.visit import ParkingVisit, ReviewEvent, VisitEvent, VisitState
from apps.api.app.schemas.operations import RetentionPolicy
from apps.api.app.services import evidence
from apps.api.app.services.auth_service import now

logger = logging.getLogger(__name__)


def policy(db: Session) -> RetentionPolicy:
    change = db.scalar(
        select(EvidenceRetentionChange)
        .order_by(EvidenceRetentionChange.version.desc())
        .limit(1)
    )
    return (
        RetentionPolicy.model_validate(change)
        if change
        else RetentionPolicy(days=30, version=0)
    )


def _eligible(db, cutoff):
    # Group all corrections back to the immutable original. Any unresolved use
    # protects the entire bundle, including a duplicate referring to this visit.
    def latest(subject):
        ids = (
            select(func.max(ReviewEvent.id))
            .where(subject.is_not(None))
            .group_by(subject)
        )
        return (
            select(subject, ReviewEvent.outcome, ReviewEvent.recorded_at)
            .where(ReviewEvent.id.in_(ids))
            .cte()
        )

    attempts = latest(ReviewEvent.attempt_id)
    visits = latest(ReviewEvent.visit_id)
    unresolved = ("escalated", "duplicate_entry", "unmatched_exit")
    disputes = (
        select(ReviewEvent.evidence_id)
        .join(attempts, attempts.c.attempt_id == ReviewEvent.attempt_id)
        .where(
            ReviewEvent.outcome == "duplicate_entry", attempts.c.outcome.in_(unresolved)
        )
    )
    # A recheck may resolve an exit against a visit before a checkout exists.
    links = union_all(
        select(evidence.visit_links),
        select(ReviewEvent.evidence_id, ReviewEvent.attempt_id).where(
            ReviewEvent.outcome == "rechecked",
            ReviewEvent.attempt_id.is_not(None),
            ReviewEvent.evidence_id != ReviewEvent.attempt_id,
        ),
    ).subquery()
    origin = func.coalesce(PlateAttempt.capture_origin_id, PlateAttempt.id)
    uses = (
        select(
            origin.label("origin"),
            PlateAttempt.status,
            PlateAttempt.updated_at,
            attempts.c.outcome,
            attempts.c.recorded_at,
            links.c.visit_id,
            ParkingVisit.state,
            VisitEvent.command,
            VisitEvent.occurred_at,
            visits.c.outcome.label("review"),
            ParkingVisit.id.in_(disputes).label("disputed"),
        )
        .select_from(PlateAttempt)
        .outerjoin(attempts, attempts.c.attempt_id == PlateAttempt.id)
        .outerjoin(links, links.c.attempt_id == PlateAttempt.id)
        .outerjoin(ParkingVisit, ParkingVisit.id == links.c.visit_id)
        .outerjoin(visits, visits.c.visit_id == links.c.visit_id)
        .outerjoin(
            VisitEvent,
            and_(
                VisitEvent.visit_id == links.c.visit_id,
                VisitEvent.version == ParkingVisit.version,
            ),
        )
        .where(
            origin.in_(
                select(CaptureEvidence.attempt_id).where(
                    CaptureEvidence.expired_at.is_(None),
                    CaptureEvidence.checksum.is_not(None),
                )
            )
        )
    )
    anchors = {}
    protected = set()
    for use in db.execute(uses):
        if use.outcome in unresolved or use.review == "escalated" or use.disputed:
            protected.add(use.origin)
            continue
        if use.visit_id:
            if (use.state, use.command) not in (
                (VisitState.COMPLETED, "confirm_departure"),
                (VisitState.CANCELLED, "cancel_entry"),
            ):
                protected.add(use.origin)
                continue
            anchor = use.occurred_at
        elif use.outcome in ("dismissed", "corrected", "rechecked"):
            anchor = use.recorded_at
        elif use.status == "DENIED":
            anchor = use.updated_at
        else:
            if use.status in ("RETRY", "REVIEW", "HELD"):
                protected.add(use.origin)
            continue
        anchors[use.origin] = max(anchors.get(use.origin, anchor), anchor)
    return [
        key
        for key, anchor in anchors.items()
        if key not in protected and anchor <= cutoff
    ]


def run_cleanup(engine):
    with Session(engine) as db, db.begin():
        # Readers of this lock can still work concurrently. Re-read policy and
        # all links only after earlier holds and lane decisions have committed.
        db.execute(text("SELECT pg_advisory_xact_lock(73210953)"))
        instant = now()
        eligible = _eligible(db, instant - timedelta(days=policy(db).days))
        if eligible:
            root = evidence.directory()
            for row in db.scalars(
                select(CaptureEvidence)
                .where(
                    CaptureEvidence.attempt_id == any_(eligible),
                    CaptureEvidence.expired_at.is_(None),
                    CaptureEvidence.checksum.is_not(None),
                )
                .with_for_update()
            ):
                path = root / f"{row.id.hex}.evidence"
                if not path.is_file() or path.is_symlink():
                    row.missing_reason = "Private image file is missing."
                    continue
                if row.missing_reason and evidence._load(row) is None:
                    continue
                row.expired_at = instant

    # Commit the irreversible decision before unlinking. After an interrupted
    # delete, a missing file is a successful retry, never a new MISSING record.
    with Session(engine) as db, db.begin():
        pending = (
            select(CaptureEvidence)
            .where(
                CaptureEvidence.expired_at.is_not(None),
                CaptureEvidence.deleted_at.is_(None),
            )
            .with_for_update(skip_locked=True)
        )
        for row in db.scalars(pending):
            try:
                (evidence.directory() / f"{row.id.hex}.evidence").unlink(
                    missing_ok=True
                )
            except OSError:
                logger.warning(
                    "Expired photo deletion failed. Will retry on the next pass."
                )
            else:
                row.deleted_at = now()


async def schedule(engine):
    while True:
        try:
            await run_in_threadpool(run_cleanup, engine)
        except Exception:
            logger.exception("Photo cleanup failed. Will retry on the next pass.")
        await sleep(3600)
