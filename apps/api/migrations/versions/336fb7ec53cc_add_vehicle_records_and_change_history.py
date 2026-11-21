"""Add vehicle records and change history"""

from alembic import op
import sqlalchemy as sa

revision = "336fb7ec53cc"
down_revision = "e004c033d153"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "vehicles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("plate", sa.String(length=10), nullable=False),
        sa.Column("customer_name", sa.String(length=100), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="valid_vehicle_plate"
        ),
        sa.CheckConstraint("version > 0", name="positive_vehicle_version"),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("plate"),
    )
    op.create_table(
        "vehicle_changes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vehicle_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column("action", sa.String(length=16), nullable=False),
        sa.Column("old_plate", sa.String(length=10), nullable=True),
        sa.Column("new_plate", sa.String(length=10), nullable=False),
        sa.Column("old_customer_name", sa.String(length=100), nullable=True),
        sa.Column("new_customer_name", sa.String(length=100), nullable=True),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "action IN ('registered', 'updated')", name="valid_vehicle_change_action"
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["vehicle_id"],
            ["vehicles.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_vehicle_changes_vehicle_created",
        "vehicle_changes",
        ["vehicle_id", "created_at", "id"],
        unique=False,
    )


def downgrade():
    op.drop_index("ix_vehicle_changes_vehicle_created", table_name="vehicle_changes")
    op.drop_table("vehicle_changes")
    op.drop_table("vehicles")
