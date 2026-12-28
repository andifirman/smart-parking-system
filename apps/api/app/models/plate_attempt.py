from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from apps.api.app.models.auth import Base


class PlateAttempt(Base):
    __tablename__ = "plate_attempts"
    __table_args__ = (
        CheckConstraint("direction IN ('entry', 'exit')", name="attempt_direction"),
        CheckConstraint(
            "status IN ('RETRY', 'REVIEW', 'READY', 'VERIFIED', 'DENIED', 'HELD')",
            name="attempt_status",
        ),
        CheckConstraint(
            "source IN ('ANPR', 'MANUAL', 'CORRECTED')", name="attempt_source"
        ),
        CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="attempt_plate"
        ),
        CheckConstraint(
            "(status IN ('READY', 'VERIFIED')) = (plate IS NOT NULL) AND "
            "(plate IS NULL) = (source IS NULL)",
            name="attempt_identified",
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    direction: Mapped[str] = mapped_column(String(5))
    lane: Mapped[str] = mapped_column(String(16))
    reads: Mapped[list] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(8))
    plate: Mapped[str | None] = mapped_column(String(10))
    source: Mapped[str | None] = mapped_column(String(9))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # A correction reuses the original capture without copying private images.
    capture_origin_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("plate_attempts.id")
    )


class CaptureEvidence(Base):
    __tablename__ = "capture_evidence"
    __table_args__ = (
        UniqueConstraint("attempt_id", "frame"),
        CheckConstraint(
            "deleted_at IS NULL OR expired_at IS NOT NULL",
            name="expiry_before_deletion",
        ),
        CheckConstraint("frame BETWEEN 1 AND 3", name="evidence_frame"),
        CheckConstraint(
            "checksum IS NOT NULL OR missing_reason IS NOT NULL",
            name="evidence_outcome",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    attempt_id: Mapped[UUID] = mapped_column(ForeignKey("plate_attempts.id"))
    frame: Mapped[int]
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
    checksum: Mapped[str | None] = mapped_column(String(64))
    missing_reason: Mapped[str | None] = mapped_column(String(120))
    expired_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class EvidenceRetentionChange(Base):
    """The highest version is the current setting. No changes means 30 days."""

    __tablename__ = "evidence_retention_changes"
    __table_args__ = (
        CheckConstraint("days BETWEEN 1 AND 36500", name="retention_period"),
    )
    version: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    days: Mapped[int]
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
