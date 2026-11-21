from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from apps.api.app.models.auth import Base


class MembershipConfiguration(Base):
    __tablename__ = "membership_configuration"
    __table_args__ = (
        CheckConstraint("id = 1", name="single_membership_configuration"),
        CheckConstraint("version > 0", name="positive_membership_config_version"),
        CheckConstraint(
            "fee_rupiah >= 0 AND validity_days > 0", name="valid_membership_fee_period"
        ),
        CheckConstraint(
            "(benefit_type = 'free' AND benefit_value IS NULL) OR "
            "(benefit_type = 'fixed' AND benefit_value IS NOT NULL AND benefit_value >= 0) OR "
            "(benefit_type = 'percentage' AND benefit_value IS NOT NULL AND benefit_value BETWEEN 0 AND 100)",
            name="valid_membership_benefit",
        ),
    )
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False, default=1)
    version: Mapped[int] = mapped_column(default=1)
    fee_rupiah: Mapped[int]
    validity_days: Mapped[int]
    benefit_type: Mapped[str] = mapped_column(String(16))
    benefit_value: Mapped[int | None]
    updated_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class MembershipConfigurationChange(Base):
    __tablename__ = "membership_configuration_changes"
    version: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    fee_rupiah: Mapped[int]
    validity_days: Mapped[int]
    benefit_type: Mapped[str] = mapped_column(String(16))
    benefit_value: Mapped[int | None]
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    actor_name: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
