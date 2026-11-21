from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from apps.api.app.models.auth import Base


class ParkingRate(Base):
    __tablename__ = "parking_rates"
    __table_args__ = (
        CheckConstraint("amount_rupiah >= 0", name="nonnegative_parking_rate"),
        CheckConstraint("version > 0", name="positive_parking_rate_version"),
        CheckConstraint(
            "(pricing_type = 'flat' AND duration_value IS NULL AND duration_unit IS NULL) OR "
            "(pricing_type = 'duration' AND duration_value IS NOT NULL AND duration_value > 0 "
            "AND duration_unit IS NOT NULL AND duration_unit IN ('minutes', 'hours'))",
            name="valid_parking_rate_terms",
        ),
        Index(
            "uq_parking_rates_default",
            "is_default",
            unique=True,
            postgresql_where=text("is_default"),
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100))
    pricing_type: Mapped[str] = mapped_column(String(16))
    amount_rupiah: Mapped[int]
    duration_value: Mapped[int | None]
    duration_unit: Mapped[str | None] = mapped_column(String(8))
    is_default: Mapped[bool] = mapped_column(default=False)
    version: Mapped[int] = mapped_column(default=1)
    updated_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ParkingRateChange(Base):
    __tablename__ = "parking_rate_changes"
    __table_args__ = (
        CheckConstraint(
            "action IN ('created', 'updated', 'default_selected')",
            name="valid_parking_rate_action",
        ),
        Index("ix_parking_rate_changes_rate_created", "rate_id", "created_at", "id"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    rate_id: Mapped[UUID] = mapped_column(ForeignKey("parking_rates.id"))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    action: Mapped[str] = mapped_column(String(20))
    version: Mapped[int]
    name: Mapped[str] = mapped_column(String(100))
    pricing_type: Mapped[str] = mapped_column(String(16))
    amount_rupiah: Mapped[int]
    duration_value: Mapped[int | None]
    duration_unit: Mapped[str | None] = mapped_column(String(8))
    previous_default_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("parking_rates.id")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
