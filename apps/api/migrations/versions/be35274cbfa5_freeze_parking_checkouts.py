"""freeze parking checkouts"""

from alembic import op
import sqlalchemy as sa

revision = "be35274cbfa5"
down_revision = "067b4ebd5626"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "parking_checkouts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("visit_id", sa.Uuid(), nullable=False),
        sa.Column("exit_attempt_id", sa.Uuid(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("billable_microseconds", sa.BigInteger(), nullable=False),
        sa.Column("regular_rupiah", sa.BigInteger(), nullable=False),
        sa.Column("discount_rupiah", sa.BigInteger(), nullable=False),
        sa.Column("payable_rupiah", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("cancellation_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint(
            "status IN ('unpaid', 'payment_pending', 'settled', 'cancelled') AND (status = 'cancelled') = (cancellation_id IS NOT NULL)",
            name="valid_checkout_status",
        ),
        sa.CheckConstraint(
            "billable_microseconds >= 0 AND payable_rupiah >= 0 AND discount_rupiah >= 0 AND regular_rupiah = payable_rupiah + discount_rupiah",
            name="valid_checkout_totals",
        ),
        sa.ForeignKeyConstraint(
            ["cancellation_id"],
            ["parking_visit_events.request_id"],
        ),
        sa.ForeignKeyConstraint(
            ["exit_attempt_id"],
            ["plate_attempts.id"],
        ),
        sa.ForeignKeyConstraint(
            ["id"],
            ["parking_visit_events.request_id"],
        ),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["parking_visits.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("cancellation_id"),
    )
    op.create_index(
        "uq_current_checkout",
        "parking_checkouts",
        ["visit_id"],
        unique=True,
        postgresql_where=sa.text("cancellation_id IS NULL"),
    )


def downgrade():
    op.execute("LOCK TABLE parking_checkouts IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_checkouts) THEN
                RAISE EXCEPTION 'Cannot drop parking checkout history. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("parking_checkouts")
