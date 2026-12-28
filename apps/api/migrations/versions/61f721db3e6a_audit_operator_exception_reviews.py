"""audit operator exception reviews"""

from alembic import op
import sqlalchemy as sa

revision = "61f721db3e6a"
down_revision = "98af3126ad07"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "parking_reviews",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("visit_id", sa.Uuid(), nullable=True),
        sa.Column("attempt_id", sa.Uuid(), nullable=True),
        sa.Column("evidence_id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("actor_name", sa.String(length=100), nullable=False),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("clock_timestamp()"),
            nullable=False,
        ),
        sa.Column("reason", sa.String(length=500), nullable=False),
        sa.Column("before", sa.String(length=40), nullable=False),
        sa.Column("after", sa.String(length=40), nullable=False),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.CheckConstraint(
            "num_nonnulls(visit_id, attempt_id) = 1", name="one_review_subject"
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["plate_attempts.id"],
        ),
        sa.ForeignKeyConstraint(
            ["visit_id"],
            ["parking_visits.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_review_attempt", "parking_reviews", ["attempt_id", "id"], unique=False
    )
    op.create_index(
        "ix_review_visit", "parking_reviews", ["visit_id", "id"], unique=False
    )


def downgrade():
    op.execute("LOCK TABLE parking_reviews IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_reviews) THEN
                RAISE EXCEPTION 'Cannot discard exception reviews. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_table("parking_reviews")
