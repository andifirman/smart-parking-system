"""Add parking pricing rules and retained terms"""

from alembic import op
import sqlalchemy as sa

revision = "5172b1bcef4c"
down_revision = "336fb7ec53cc"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "parking_rates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("pricing_type", sa.String(length=16), nullable=False),
        sa.Column("amount_rupiah", sa.Integer(), nullable=False),
        sa.Column("duration_value", sa.Integer(), nullable=True),
        sa.Column("duration_unit", sa.String(length=8), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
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
            "(pricing_type = 'flat' AND duration_value IS NULL AND duration_unit IS NULL) OR (pricing_type = 'duration' AND duration_value IS NOT NULL AND duration_value > 0 AND duration_unit IS NOT NULL AND duration_unit IN ('minutes', 'hours'))",
            name="valid_parking_rate_terms",
        ),
        sa.CheckConstraint("amount_rupiah >= 0", name="nonnegative_parking_rate"),
        sa.CheckConstraint("version > 0", name="positive_parking_rate_version"),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_parking_rates_default",
        "parking_rates",
        ["is_default"],
        unique=True,
        postgresql_where=sa.text("is_default"),
    )
    op.create_table(
        "parking_rate_changes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("rate_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("pricing_type", sa.String(length=16), nullable=False),
        sa.Column("amount_rupiah", sa.Integer(), nullable=False),
        sa.Column("duration_value", sa.Integer(), nullable=True),
        sa.Column("duration_unit", sa.String(length=8), nullable=True),
        sa.Column("previous_default_id", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "action IN ('created', 'updated', 'default_selected')",
            name="valid_parking_rate_action",
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["previous_default_id"],
            ["parking_rates.id"],
        ),
        sa.ForeignKeyConstraint(
            ["rate_id"],
            ["parking_rates.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_parking_rate_changes_rate_created",
        "parking_rate_changes",
        ["rate_id", "created_at", "id"],
        unique=False,
    )


def downgrade():
    op.drop_index(
        "ix_parking_rate_changes_rate_created", table_name="parking_rate_changes"
    )
    op.drop_table("parking_rate_changes")
    op.drop_index(
        "uq_parking_rates_default",
        table_name="parking_rates",
        postgresql_where=sa.text("is_default"),
    )
    op.drop_table("parking_rates")
