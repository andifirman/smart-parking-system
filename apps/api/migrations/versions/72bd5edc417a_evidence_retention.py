"""Audit photo retention settings and durable deletion decisions."""

from alembic import op
import sqlalchemy as sa

revision = "72bd5edc417a"
down_revision = "9f0d81e23b46"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "evidence_retention_changes",
        sa.Column("version", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("days", sa.Integer(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.CheckConstraint("days BETWEEN 1 AND 36500", name="retention_period"),
    )
    op.add_column(
        "capture_evidence", sa.Column("expired_at", sa.DateTime(timezone=True))
    )
    op.add_column(
        "capture_evidence", sa.Column("deleted_at", sa.DateTime(timezone=True))
    )
    op.create_check_constraint(
        "expiry_before_deletion",
        "capture_evidence",
        "deleted_at IS NULL OR expired_at IS NOT NULL",
    )


def downgrade():
    op.execute(
        "LOCK TABLE evidence_retention_changes, capture_evidence IN ACCESS EXCLUSIVE MODE"
    )
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM evidence_retention_changes)
               OR EXISTS (SELECT 1 FROM capture_evidence WHERE expired_at IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot discard evidence retention history. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_constraint("expiry_before_deletion", "capture_evidence")
    op.drop_column("capture_evidence", "deleted_at")
    op.drop_column("capture_evidence", "expired_at")
    op.drop_table("evidence_retention_changes")
