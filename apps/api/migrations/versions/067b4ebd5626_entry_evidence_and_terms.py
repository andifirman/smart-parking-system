"""retain simulated entry evidence and visit terms"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "067b4ebd5626"
down_revision = "189c18a4280c"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "entry_observations",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("visit_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("expected_version", sa.Integer(), nullable=False),
        sa.Column("outcome", sa.String(length=8), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.Column(
            "snapshot",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
        sa.CheckConstraint(
            "outcome IN ('passed', 'reversed', 'timeout')", name="entry_outcome"
        ),
        sa.CheckConstraint(
            "occurred_at <= recorded_at", name="entry_observation_order"
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["parking_visits.id"],
        ),
        sa.PrimaryKeyConstraint("request_id"),
    )
    op.create_index(
        "uq_entry_outcome",
        "entry_observations",
        ["visit_id", sa.literal_column("(outcome = 'timeout')")],
        unique=True,
    )
    op.add_column(
        "parking_visits",
        sa.Column(
            "entry_snapshot",
            postgresql.JSONB(none_as_null=True, astext_type=sa.Text()),
            nullable=True,
        ),
    )

    op.create_check_constraint(
        "snapshot_after_entry",
        "parking_visits",
        "entry_snapshot IS NULL OR entered_at IS NOT NULL",
    )


def downgrade():
    op.execute("LOCK TABLE parking_visits, entry_observations IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM entry_observations)
                OR EXISTS (SELECT 1 FROM parking_visits WHERE entry_snapshot IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot drop parking visit history for entry evidence. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_constraint("snapshot_after_entry", "parking_visits", type_="check")
    op.drop_column("parking_visits", "entry_snapshot")
    op.drop_index("uq_entry_outcome", table_name="entry_observations")
    op.drop_table("entry_observations")
