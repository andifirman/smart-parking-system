from datetime import datetime
from enum import StrEnum
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from apps.api.app.models.auth import Base


class VisitState(StrEnum):
    PENDING_ENTRY = "PENDING_ENTRY"
    ACTIVE = "ACTIVE"
    CHECKOUT_PENDING = "CHECKOUT_PENDING"
    AWAITING_DEPARTURE = "AWAITING_DEPARTURE"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


OPEN_STATES = (
    VisitState.PENDING_ENTRY,
    VisitState.ACTIVE,
    VisitState.CHECKOUT_PENDING,
    VisitState.AWAITING_DEPARTURE,
)
state_type = Enum(
    VisitState, native_enum=False, create_constraint=True, name="valid_visit_state"
)


class ParkingVisit(Base):
    __tablename__ = "parking_visits"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    attempt_id: Mapped[UUID] = mapped_column(unique=True)
    lane: Mapped[str] = mapped_column(String(64))
    plate: Mapped[str] = mapped_column(String(10))
    vehicle_id: Mapped[UUID | None] = mapped_column(ForeignKey("vehicles.id"))
    # Readiness at authorization only. Passage determines the actual billing terms.
    entry_pricing: Mapped[str | None] = mapped_column(String(7))
    entry_snapshot: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    state: Mapped[VisitState] = mapped_column(state_type)
    version: Mapped[int]
    entered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    departed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    actual_microseconds: Mapped[int | None] = mapped_column(
        BigInteger,
        Computed(
            "(EXTRACT(EPOCH FROM (departed_at - entered_at)) * 1000000)::bigint",
            persisted=True,
        ),
    )

    __table_args__ = (
        CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="valid_visit_plate"
        ),
        CheckConstraint("version > 0", name="positive_visit_version"),
        CheckConstraint(
            "entry_snapshot IS NULL OR entered_at IS NOT NULL",
            name="snapshot_after_entry",
        ),
        CheckConstraint(
            "entry_pricing IN ('regular', 'member')", name="valid_entry_pricing"
        ),
        CheckConstraint(
            "(state IN ('PENDING_ENTRY', 'CANCELLED') AND entered_at IS NULL) OR "
            "(state NOT IN ('PENDING_ENTRY', 'CANCELLED') AND entered_at IS NOT NULL AND vehicle_id IS NOT NULL)",
            name="visit_confirmed_entry",
        ),
        CheckConstraint(
            "(state = 'COMPLETED') = (departed_at IS NOT NULL) AND departed_at >= entered_at",
            name="visit_confirmed_departure",
        ),
        Index(
            "uq_open_visit_plate",
            plate,
            unique=True,
            postgresql_where=state.in_(OPEN_STATES),
        ),
        Index(
            "uq_open_visit_vehicle",
            vehicle_id,
            unique=True,
            postgresql_where=state.in_(OPEN_STATES),
        ),
    )


class VisitEvent(Base):
    __tablename__ = "parking_visit_events"
    __table_args__ = (
        UniqueConstraint("visit_id", "version"),
        CheckConstraint("occurred_at <= recorded_at", name="visit_event_time_order"),
    )

    request_id: Mapped[UUID] = mapped_column(primary_key=True)
    request_hash: Mapped[str] = mapped_column(String(64))
    exit_attempt_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("plate_attempts.id"), index=True
    )
    visit_id: Mapped[UUID] = mapped_column(ForeignKey("parking_visits.id"))
    version: Mapped[int]
    command: Mapped[str] = mapped_column(String(32))
    previous_state: Mapped[VisitState | None] = mapped_column(
        Enum(VisitState, native_enum=False)
    )
    state: Mapped[VisitState] = mapped_column(state_type)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    reason: Mapped[str | None] = mapped_column(String(500))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class EntryObservation(Base):
    """Simulated movement evidence survives a failed visit transaction."""

    __tablename__ = "entry_observations"

    request_id: Mapped[UUID] = mapped_column(primary_key=True)
    visit_id: Mapped[UUID] = mapped_column(ForeignKey("parking_visits.id"))
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    expected_version: Mapped[int]
    outcome: Mapped[str] = mapped_column(String(8))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
    snapshot: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))

    __table_args__ = (
        CheckConstraint(
            "outcome IN ('passed', 'reversed', 'timeout')", name="entry_outcome"
        ),
        CheckConstraint("occurred_at <= recorded_at", name="entry_observation_order"),
        Index("uq_entry_outcome", visit_id, (outcome == "timeout"), unique=True),
    )


class ParkingCheckout(Base):
    __tablename__ = "parking_checkouts"

    # Each confirmation event identifies one immutable quote, including after cancellation.
    id: Mapped[UUID] = mapped_column(
        ForeignKey("parking_visit_events.request_id"), primary_key=True
    )
    visit_id: Mapped[UUID] = mapped_column(ForeignKey("parking_visits.id"))
    exit_attempt_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("plate_attempts.id")
    )
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    billable_microseconds: Mapped[int] = mapped_column(BigInteger)
    regular_rupiah: Mapped[int] = mapped_column(BigInteger)
    discount_rupiah: Mapped[int] = mapped_column(BigInteger)
    payable_rupiah: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(16), default="unpaid")
    cash_reference: Mapped[UUID | None] = mapped_column(unique=True)
    cash_attempt_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("plate_attempts.id")
    )
    cash_reported_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cash_report_attempt_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("plate_attempts.id")
    )
    cancellation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("parking_visit_events.request_id"), unique=True
    )

    __table_args__ = (
        CheckConstraint(
            "billable_microseconds >= 0 AND payable_rupiah >= 0 AND discount_rupiah >= 0 "
            "AND regular_rupiah = payable_rupiah + discount_rupiah",
            name="valid_checkout_totals",
        ),
        CheckConstraint(
            "status IN ('unpaid', 'payment_pending', 'settled', 'cancelled') AND "
            "(status = 'cancelled') = (cancellation_id IS NOT NULL)",
            name="valid_checkout_status",
        ),
        CheckConstraint(
            "(cash_reference IS NULL) = (cash_attempt_id IS NULL) AND "
            "(cash_reference IS NULL OR (status IN ('payment_pending','settled') AND payable_rupiah > 0))",
            name="valid_cash_reservation",
        ),
        CheckConstraint(
            "(cash_reported_at IS NULL) = (cash_report_attempt_id IS NULL) AND "
            "(cash_reported_at IS NULL OR (cash_reference IS NOT NULL AND cash_reported_at >= confirmed_at))",
            name="valid_cash_report",
        ),
        Index("ix_pending_cash", id, postgresql_where=status == "payment_pending"),
        Index(
            "uq_current_checkout",
            visit_id,
            unique=True,
            postgresql_where=cancellation_id.is_(None),
        ),
    )

    @property
    def cash_status(self) -> str | None:
        if self.status != "payment_pending":
            return None
        return "reported" if self.cash_reported_at else "reserved"

    @property
    def can_cancel(self) -> bool:
        return self.status == "unpaid" and self.payable_rupiah > 0


class ParkingSettlement(Base):
    __tablename__ = "parking_settlements"
    __table_args__ = (
        CheckConstraint(
            "(amount_rupiah = 0 AND method = 'NO_PAYMENT_REQUIRED') OR "
            "(amount_rupiah > 0 AND method = 'CASH')",
            name="valid_parking_settlement",
        ),
    )

    request_id: Mapped[UUID] = mapped_column(
        ForeignKey("parking_visit_events.request_id"), primary_key=True
    )
    visit_id: Mapped[UUID] = mapped_column(ForeignKey("parking_visits.id"), unique=True)
    checkout_id: Mapped[UUID] = mapped_column(
        ForeignKey("parking_checkouts.id"), unique=True
    )
    plate: Mapped[str] = mapped_column(String(10))
    method: Mapped[str] = mapped_column(String(20))
    amount_rupiah: Mapped[int] = mapped_column(BigInteger)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    settled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class ReviewEvent(Base):
    """Append-only exception decisions for either a visit or an independent read."""

    __tablename__ = "parking_reviews"
    __table_args__ = (
        CheckConstraint(
            "num_nonnulls(visit_id, attempt_id) = 1", name="one_review_subject"
        ),
        Index("ix_review_visit", "visit_id", "id"),
        Index("ix_review_attempt", "attempt_id", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    visit_id: Mapped[UUID | None] = mapped_column(ForeignKey("parking_visits.id"))
    attempt_id: Mapped[UUID | None] = mapped_column(ForeignKey("plate_attempts.id"))
    evidence_id: Mapped[UUID]
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
    reason: Mapped[str] = mapped_column(String(500))
    before: Mapped[str] = mapped_column(String(40))
    after: Mapped[str] = mapped_column(String(40))
    outcome: Mapped[str] = mapped_column(String(32))
