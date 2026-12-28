"""Private, immutable image bundles. PostgreSQL selects the live references."""

import base64
import errno
import hashlib
import logging
import os
import re
from pathlib import Path
from uuid import uuid4

from sqlalchemy import event, select, text, union_all
from sqlalchemy.orm import Session

from apps.api.app.models.plate_attempt import CaptureEvidence, PlateAttempt
from apps.api.app.models.visit import ParkingVisit, ParkingCheckout, VisitEvent
from apps.api.app.schemas.operations import EvidenceImages, EvidencePreview
from apps.api.app.schemas.responses import AnprResult
from parking_vision.recognition.plates import normalize_plate_text

logger = logging.getLogger(__name__)
PROJECT_ROOT = Path(__file__).resolve().parents[4]


# Both review access and retention must follow every saved use of a frame.
visit_links = union_all(
    select(ParkingVisit.id.label("visit_id"), ParkingVisit.attempt_id),
    select(VisitEvent.visit_id, VisitEvent.exit_attempt_id).where(
        VisitEvent.exit_attempt_id.is_not(None)
    ),
    *(
        select(ParkingCheckout.visit_id, column).where(column.is_not(None))
        for column in (
            ParkingCheckout.exit_attempt_id,
            ParkingCheckout.cash_attempt_id,
            ParkingCheckout.cash_report_attempt_id,
        )
    ),
).subquery()


def directory() -> Path:
    root = (
        Path(os.getenv("EVIDENCE_DIR") or "~/.local/share/smart-parking/evidence")
        .expanduser()
        .resolve()
    )
    if root.is_relative_to(PROJECT_ROOT):
        raise PermissionError("Keep evidence outside the project and static assets.")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_mode & 0o077:
        raise PermissionError("Evidence directory must be private.")
    return root


def _discard(path: Path):
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.warning("Private evidence cleanup failed. Run reconciliation.")


def _store(row: CaptureEvidence, images: EvidenceImages):
    staged = None
    try:
        root = directory()
        staged = root / f"{row.id.hex}.part"
        data = images.model_dump_json().encode()
        with os.fdopen(
            os.open(staged, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb"
        ) as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        staged.rename(staged.with_suffix(".evidence"))
        row.checksum = hashlib.sha256(data).hexdigest()
    except OSError as exc:
        if staged and not isinstance(exc, FileExistsError):
            _discard(staged)
        if exc.errno in (errno.ENOSPC, errno.EDQUOT):
            row.missing_reason = "Private image storage is full."
        elif isinstance(exc, PermissionError):
            row.missing_reason = "Private image storage access denied."
        else:
            row.missing_reason = "Private image storage write failed."
        logger.warning(row.missing_reason)


def _load(row: CaptureEvidence) -> EvidenceImages | None:
    if row.expired_at or row.checksum is None:
        return None
    try:
        path = directory() / f"{row.id.hex}.evidence"
        if path.is_symlink():
            raise PermissionError()
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != row.checksum:
            raise ValueError()
        images = EvidenceImages.model_validate_json(data)
    except FileNotFoundError:
        row.missing_reason = "Private image file is missing."
    except OSError:
        row.missing_reason = "Private image storage is unreadable."
    except ValueError:
        row.missing_reason = "Private image file is incomplete or damaged."
    else:
        row.missing_reason = None
        return images
    return None


def select_frames(
    db: Session, attempt: PlateAttempt, plate: str | None, *, pending=False
):
    """An unresolved conflict can still select an earlier OCR candidate."""
    if len(attempt.reads) < 2:
        return
    latest = {
        normalize_plate_text(read["plate_text"]): number
        for number, frame in enumerate(attempt.reads, 1)
        for read in frame
        if read["plate_text"]
    }
    last = len(attempt.reads)
    keep = {last, *latest.values()} if pending else {latest.get(plate, last)}
    discarded = db.scalars(
        select(CaptureEvidence).where(
            CaptureEvidence.attempt_id == attempt.id,
            CaptureEvidence.frame.not_in(keep),
        )
    ).all()
    if not discarded:
        return
    ids = [row.id for row in discarded]
    for row in discarded:
        db.delete(row)

    # A failed transaction must leave the previous selection intact.
    @event.listens_for(db, "after_commit", once=True)
    def remove_unused(_session):
        try:
            root = directory()
        except OSError:
            logger.warning("Private evidence cleanup unavailable. Run reconciliation.")
            return
        for key in ids:
            _discard(root / f"{key.hex}.evidence")


def save_capture(
    db: Session,
    attempt: PlateAttempt,
    result: AnprResult,
    content: bytes,
    media_type: str,
):
    db.flush()
    # Reconciliation cannot treat an in-flight write as an orphan.
    db.execute(text("SELECT pg_advisory_xact_lock_shared(73210952)"))
    row = CaptureEvidence(id=uuid4(), attempt_id=attempt.id, frame=len(attempt.reads))
    _store(
        row,
        EvidenceImages(
            media_type=media_type,
            vehicle_base64=base64.b64encode(content).decode("ascii"),
            crops_base64=[item.crop_image_base64 for item in result.detections],
        ),
    )
    db.add(row)
    select_frames(db, attempt, attempt.plate, pending=attempt.status != "READY")
    return row.missing_reason


def preview(db: Session, attempt: PlateAttempt) -> EvidencePreview:
    row = db.scalar(
        select(CaptureEvidence)
        .where(CaptureEvidence.attempt_id == (attempt.capture_origin_id or attempt.id))
        .order_by(CaptureEvidence.frame.desc())
        .limit(1)
        .with_for_update()
    )
    images = _load(row) if row else None
    reason = (
        "No camera capture for this read."
        if not attempt.reads
        else "No saved image for this read."
    )
    expired_at = row.expired_at if row else None
    return EvidencePreview(
        status="EXPIRED" if expired_at else "AVAILABLE" if images else "MISSING",
        expired_at=expired_at,
        direction=attempt.direction,
        plate=attempt.plate,
        source=attempt.source,
        frame=row.frame if row else None,
        captured_at=row.captured_at if row else None,
        missing_reason=row.missing_reason if row else reason,
        images=images,
        reads=attempt.reads[row.frame - 1] if row else [],
    )


def reconcile(db: Session, *, remove_orphans: bool):
    """Check stored content and only remove explicitly requested, unreferenced files."""
    db.execute(text("SELECT pg_advisory_xact_lock(73210952)"))
    live = set()
    missing = 0
    for row in db.scalars(select(CaptureEvidence).with_for_update()):
        if row.checksum and not row.deleted_at:
            live.add(f"{row.id.hex}.evidence")
        if row.expired_at:
            continue
        if _load(row) is None:
            missing += 1
    orphans = 0
    for path in directory().iterdir():
        if (
            re.fullmatch(r"[0-9a-f]{32}\.(part|evidence)", path.name)
            and path.name not in live
        ):
            orphans += 1
            if remove_orphans:
                path.unlink(missing_ok=True)
    return missing, orphans
