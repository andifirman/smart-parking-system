"""Add parking visits and transition history"""

from alembic import op
import sqlalchemy as sa

revision = "649967aceb26"
down_revision = "42c365c27a8a"
branch_labels = None
depends_on = None


def upgrade():
    state_type = sa.Enum(
        "PENDING_ENTRY",
        "ACTIVE",
        "CHECKOUT_PENDING",
        "AWAITING_DEPARTURE",
        "COMPLETED",
        "CANCELLED",
        name="valid_visit_state",
        native_enum=False,
        create_constraint=True,
    )
    op.create_table(
        "parking_visits",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("attempt_id", sa.Uuid(), nullable=False),
        sa.Column("lane", sa.String(length=64), nullable=False),
        sa.Column("plate", sa.String(length=10), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=True),
        sa.Column("state", state_type, nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("entered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("departed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(state = 'COMPLETED') = (departed_at IS NOT NULL) AND departed_at >= entered_at",
            name="visit_confirmed_departure",
        ),
        sa.CheckConstraint(
            "(state IN ('PENDING_ENTRY', 'CANCELLED') AND entered_at IS NULL) OR (state NOT IN ('PENDING_ENTRY', 'CANCELLED') AND entered_at IS NOT NULL AND vehicle_id IS NOT NULL)",
            name="visit_confirmed_entry",
        ),
        sa.CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="valid_visit_plate"
        ),
        sa.CheckConstraint("version > 0", name="positive_visit_version"),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("attempt_id"),
    )
    open_visit = sa.text(
        "state IN ('PENDING_ENTRY', 'ACTIVE', 'CHECKOUT_PENDING', 'AWAITING_DEPARTURE')"
    )
    op.create_index(
        "uq_open_visit_plate",
        "parking_visits",
        ["plate"],
        unique=True,
        postgresql_where=open_visit,
    )
    op.create_index(
        "uq_open_visit_vehicle",
        "parking_visits",
        ["vehicle_id"],
        unique=True,
        postgresql_where=open_visit,
    )
    op.create_table(
        "parking_visit_events",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("request_hash", sa.String(length=64), nullable=False),
        sa.Column("visit_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("command", sa.String(length=32), nullable=False),
        sa.Column("previous_state", sa.String(state_type.length), nullable=True),
        sa.Column("state", state_type, nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.CheckConstraint("occurred_at <= recorded_at", name="visit_event_time_order"),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["parking_visits.id"],
        ),
        sa.PrimaryKeyConstraint("request_id"),
        sa.UniqueConstraint("visit_id", "version"),
    )


def downgrade():
    op.execute("LOCK TABLE parking_visits IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_visits) THEN
                RAISE EXCEPTION 'Cannot drop parking visit history. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("parking_visit_events")
    op.drop_table("parking_visits")
