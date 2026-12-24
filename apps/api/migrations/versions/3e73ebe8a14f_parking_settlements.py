"""record parking settlements and reserve cash"""

from alembic import op
import sqlalchemy as sa

revision = "3e73ebe8a14f"
down_revision = "be35274cbfa5"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "parking_settlements",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("visit_id", sa.Uuid(), nullable=False),
        sa.Column("checkout_id", sa.Uuid(), nullable=False),
        sa.Column("plate", sa.String(length=10), nullable=False),
        sa.Column("method", sa.String(length=20), nullable=False),
        sa.Column("amount_rupiah", sa.BigInteger(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "(amount_rupiah = 0 AND method = 'NO_PAYMENT_REQUIRED') OR (amount_rupiah > 0 AND method = 'CASH')",
            name="valid_parking_settlement",
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["checkout_id"],
            ["parking_checkouts.id"],
        ),
        sa.ForeignKeyConstraint(
            ["request_id"],
            ["parking_visit_events.request_id"],
        ),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["parking_visits.id"],
        ),
        sa.PrimaryKeyConstraint("request_id"),
        sa.UniqueConstraint("checkout_id"),
        sa.UniqueConstraint("visit_id"),
    )
    op.add_column(
        "parking_checkouts", sa.Column("cash_reference", sa.Uuid(), nullable=True)
    )
    op.add_column(
        "parking_checkouts", sa.Column("cash_attempt_id", sa.Uuid(), nullable=True)
    )
    op.create_unique_constraint(
        "uq_checkout_cash_reference", "parking_checkouts", ["cash_reference"]
    )
    op.create_foreign_key(
        "fk_checkout_cash_attempt",
        "parking_checkouts",
        "plate_attempts",
        ["cash_attempt_id"],
        ["id"],
    )

    op.create_check_constraint(
        "valid_cash_reservation",
        "parking_checkouts",
        "(cash_reference IS NULL) = (cash_attempt_id IS NULL) AND "
        "(cash_reference IS NULL OR (status IN ('payment_pending','settled') AND payable_rupiah > 0))",
    )
    op.execute("""
        CREATE FUNCTION prevent_parking_receipt_change() RETURNS trigger
        LANGUAGE plpgsql AS $$ BEGIN
            RAISE EXCEPTION 'Parking receipts are immutable';
        END $$;
    """)
    op.execute("""
        CREATE TRIGGER immutable_parking_receipts
        BEFORE UPDATE OR DELETE ON parking_settlements
        FOR EACH ROW EXECUTE FUNCTION prevent_parking_receipt_change()
    """)


def downgrade():
    op.execute(
        "LOCK TABLE parking_checkouts, parking_settlements IN ACCESS EXCLUSIVE MODE"
    )
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_settlements)
                OR EXISTS (SELECT 1 FROM parking_checkouts WHERE cash_reference IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot drop parking receipts or cash reservations. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("parking_settlements")
    op.execute("DROP FUNCTION prevent_parking_receipt_change()")
    op.drop_constraint("valid_cash_reservation", "parking_checkouts", type_="check")
    op.drop_constraint(
        "fk_checkout_cash_attempt", "parking_checkouts", type_="foreignkey"
    )
    op.drop_constraint(
        "uq_checkout_cash_reference", "parking_checkouts", type_="unique"
    )
    op.drop_column("parking_checkouts", "cash_attempt_id")
    op.drop_column("parking_checkouts", "cash_reference")
