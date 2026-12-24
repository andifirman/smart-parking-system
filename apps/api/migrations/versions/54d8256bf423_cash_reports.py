"""Retain a cash report even when the receipt transaction fails."""

import sqlalchemy as sa
from alembic import op

revision = "54d8256bf423"
down_revision = "3e73ebe8a14f"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "parking_checkouts", sa.Column("cash_reported_at", sa.DateTime(timezone=True))
    )
    op.add_column("parking_checkouts", sa.Column("cash_report_attempt_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_cash_report_attempt",
        "parking_checkouts",
        "plate_attempts",
        ["cash_report_attempt_id"],
        ["id"],
    )
    op.create_check_constraint(
        "valid_cash_report",
        "parking_checkouts",
        "(cash_reported_at IS NULL) = (cash_report_attempt_id IS NULL) AND "
        "(cash_reported_at IS NULL OR (cash_reference IS NOT NULL AND cash_reported_at >= confirmed_at))",
    )
    op.create_index(
        "ix_pending_cash",
        "parking_checkouts",
        ["id"],
        postgresql_where=sa.text("status = 'payment_pending'"),
    )


def downgrade():
    op.execute("LOCK TABLE parking_checkouts IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_checkouts WHERE cash_reported_at IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot discard cash reports. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_index("ix_pending_cash", table_name="parking_checkouts")
    op.drop_constraint("valid_cash_report", "parking_checkouts", type_="check")
    op.drop_constraint(
        "fk_cash_report_attempt", "parking_checkouts", type_="foreignkey"
    )
    op.drop_column("parking_checkouts", "cash_report_attempt_id")
    op.drop_column("parking_checkouts", "cash_reported_at")
