"""Link simulated departures to exit reads and retain actual parking duration."""

import sqlalchemy as sa
from alembic import op

revision = "98af3126ad07"
down_revision = "54d8256bf423"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "parking_visits",
        sa.Column(
            "actual_microseconds",
            sa.BigInteger(),
            sa.Computed(
                "(EXTRACT(EPOCH FROM (departed_at - entered_at)) * 1000000)::bigint",
                persisted=True,
            ),
        ),
    )
    op.add_column("parking_visit_events", sa.Column("exit_attempt_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_event_exit_attempt",
        "parking_visit_events",
        "plate_attempts",
        ["exit_attempt_id"],
        ["id"],
    )
    op.create_index(
        "ix_parking_visit_events_exit_attempt_id",
        "parking_visit_events",
        ["exit_attempt_id"],
    )


def downgrade():
    op.execute("LOCK TABLE parking_visit_events IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_visit_events WHERE exit_attempt_id IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot discard exit evidence. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_index(
        "ix_parking_visit_events_exit_attempt_id", table_name="parking_visit_events"
    )
    op.drop_constraint(
        "fk_event_exit_attempt", "parking_visit_events", type_="foreignkey"
    )
    op.drop_column("parking_visit_events", "exit_attempt_id")
    op.drop_column("parking_visits", "actual_microseconds")
