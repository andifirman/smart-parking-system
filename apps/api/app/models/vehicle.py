"""A stable vehicle identity, its optional customer name, and append-only changes."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column

from apps.api.app.models.auth import Base


class Vehicle(Base):
    __tablename__ = "vehicles"
    __table_args__ = (
        CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="valid_vehicle_plate"
        ),
        CheckConstraint("version > 0", name="positive_vehicle_version"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    plate: Mapped[str] = mapped_column(String(10), unique=True)
    customer_name: Mapped[str | None] = mapped_column(String(100))
    version: Mapped[int] = mapped_column(default=1)
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    updated_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class VehicleChange(Base):
    __tablename__ = "vehicle_changes"
    __table_args__ = (
        CheckConstraint(
            "action IN ('registered', 'updated')", name="valid_vehicle_change_action"
        ),
        Index("ix_vehicle_changes_vehicle_created", "vehicle_id", "created_at", "id"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    action: Mapped[str] = mapped_column(String(16))
    old_plate: Mapped[str | None] = mapped_column(String(10))
    new_plate: Mapped[str] = mapped_column(String(10))
    old_customer_name: Mapped[str | None] = mapped_column(String(100))
    new_customer_name: Mapped[str | None] = mapped_column(String(100))
    reason: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
