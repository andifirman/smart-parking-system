"""Add operational plate attempts"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "c590183ce0c5"
down_revision = "649967aceb26"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "plate_attempts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.String(length=5), nullable=False),
        sa.Column("lane", sa.String(length=16), nullable=False),
        sa.Column("reads", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=8), nullable=False),
        sa.Column("plate", sa.String(length=10), nullable=True),
        sa.Column("source", sa.String(length=9), nullable=True),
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
            "(status IN ('READY', 'VERIFIED')) = (plate IS NOT NULL) AND (plate IS NULL) = (source IS NULL)",
            name="attempt_identified",
        ),
        sa.CheckConstraint("direction IN ('entry', 'exit')", name="attempt_direction"),
        sa.CheckConstraint(
            "plate ~ '^[A-Z]{1,3}[0-9]{1,4}[A-Z]{0,3}$'", name="attempt_plate"
        ),
        sa.CheckConstraint(
            "source IN ('ANPR', 'MANUAL', 'CORRECTED')", name="attempt_source"
        ),
        sa.CheckConstraint(
            "status IN ('RETRY', 'REVIEW', 'READY', 'VERIFIED', 'DENIED', 'HELD')",
            name="attempt_status",
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade():
    op.execute("LOCK TABLE plate_attempts IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM plate_attempts) THEN
                RAISE EXCEPTION 'Cannot drop plate review history. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("plate_attempts")
