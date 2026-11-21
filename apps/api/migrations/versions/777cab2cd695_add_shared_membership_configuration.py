"""Add shared membership configuration"""

from alembic import op
import sqlalchemy as sa

revision = "777cab2cd695"
down_revision = "5172b1bcef4c"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "membership_configuration",
        sa.Column("id", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("fee_rupiah", sa.Integer(), nullable=False),
        sa.Column("validity_days", sa.Integer(), nullable=False),
        sa.Column("benefit_type", sa.String(length=16), nullable=False),
        sa.Column("benefit_value", sa.Integer(), nullable=True),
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
            "(benefit_type = 'free' AND benefit_value IS NULL) OR (benefit_type = 'fixed' AND benefit_value IS NOT NULL AND benefit_value >= 0) OR (benefit_type = 'percentage' AND benefit_value IS NOT NULL AND benefit_value BETWEEN 0 AND 100)",
            name="valid_membership_benefit",
        ),
        sa.CheckConstraint(
            "fee_rupiah >= 0 AND validity_days > 0", name="valid_membership_fee_period"
        ),
        sa.CheckConstraint("id = 1", name="single_membership_configuration"),
        sa.CheckConstraint("version > 0", name="positive_membership_config_version"),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "membership_configuration_changes",
        sa.Column("version", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("fee_rupiah", sa.Integer(), nullable=False),
        sa.Column("validity_days", sa.Integer(), nullable=False),
        sa.Column("benefit_type", sa.String(length=16), nullable=False),
        sa.Column("benefit_value", sa.Integer(), nullable=True),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("version"),
    )


def downgrade():
    op.drop_table("membership_configuration_changes")
    op.drop_table("membership_configuration")
