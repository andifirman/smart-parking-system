"""Link selected private captures to the original plate attempt."""

import sqlalchemy as sa
from alembic import op

revision = "9f0d81e23b46"
down_revision = "61f721db3e6a"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "plate_attempts",
        sa.Column("capture_origin_id", sa.Uuid(), sa.ForeignKey("plate_attempts.id")),
    )
    op.create_table(
        "capture_evidence",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "attempt_id", sa.Uuid(), sa.ForeignKey("plate_attempts.id"), nullable=False
        ),
        sa.Column("frame", sa.Integer(), nullable=False),
        sa.Column(
            "captured_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.Column("checksum", sa.String(64)),
        sa.Column("missing_reason", sa.String(120)),
        sa.UniqueConstraint("attempt_id", "frame"),
        sa.CheckConstraint("frame BETWEEN 1 AND 3", name="evidence_frame"),
        sa.CheckConstraint(
            "checksum IS NOT NULL OR missing_reason IS NOT NULL",
            name="evidence_outcome",
        ),
    )


def downgrade():
    op.execute("LOCK TABLE plate_attempts, capture_evidence IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM capture_evidence)
                OR EXISTS (SELECT 1 FROM plate_attempts WHERE capture_origin_id IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot discard private capture evidence. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("capture_evidence")
    op.drop_column("plate_attempts", "capture_origin_id")
