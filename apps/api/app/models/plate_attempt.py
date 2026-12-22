from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, func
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
