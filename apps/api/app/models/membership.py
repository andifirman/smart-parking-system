from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from apps.api.app.models.auth import Base
from apps.api.app.models.vehicle import Vehicle


class Membership(Base):
    __tablename__ = "memberships"
    __table_args__ = (
        CheckConstraint("expires_on >= start_date", name="valid_membership_dates"),
        CheckConstraint("version > 0", name="positive_membership_version"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), unique=True)
    vehicle: Mapped[Vehicle] = relationship(lazy="selectin")
    start_date: Mapped[date] = mapped_column(Date)
    expires_on: Mapped[date] = mapped_column(Date)
    suspended: Mapped[bool] = mapped_column(default=False)
    version: Mapped[int] = mapped_column(default=1)
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    updated_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class MembershipPayment(Base):
    __tablename__ = "membership_payments"
    __table_args__ = (
        CheckConstraint(
            "action IN ('enrollment', 'renewal')",
            name="valid_membership_payment_action",
        ),
        CheckConstraint(
            "(amount_rupiah > 0 AND method = 'cash') OR (amount_rupiah = 0 AND method = 'no_payment_required')",
            name="full_membership_payment",
        ),
        CheckConstraint(
            "validity_days > 0 AND period_end >= period_start",
            name="valid_membership_payment_period",
        ),
        Index("ix_membership_payments_member_time", "membership_id", "paid_at", "id"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    request_id: Mapped[UUID] = mapped_column(unique=True)
    request_hash: Mapped[str] = mapped_column(String(64))
    membership_id: Mapped[UUID] = mapped_column(ForeignKey("memberships.id"))
    action: Mapped[str] = mapped_column(String(16))
    amount_rupiah: Mapped[int]
    method: Mapped[str] = mapped_column(String(24))
    validity_days: Mapped[int]
    configuration_version: Mapped[int] = mapped_column(
        ForeignKey("membership_configuration_changes.version")
    )
    benefit_type: Mapped[str] = mapped_column(String(16))
    benefit_value: Mapped[int | None]
    period_start: Mapped[date]
    period_end: Mapped[date]
    previous_expiry: Mapped[date | None]
    plate: Mapped[str] = mapped_column(String(10))
    customer_name: Mapped[str] = mapped_column(String(100))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    paid_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class MembershipStatusChange(Base):
    __tablename__ = "membership_status_changes"
    __table_args__ = (
        Index(
            "ix_membership_status_member_version",
            "membership_id",
            "version",
            unique=True,
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    membership_id: Mapped[UUID] = mapped_column(ForeignKey("memberships.id"))
    version: Mapped[int]
    suspended: Mapped[bool]
    reason: Mapped[str | None] = mapped_column(String(500))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
