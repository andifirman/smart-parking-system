"""Store entry pricing check"""

from alembic import op
import sqlalchemy as sa

revision = "189c18a4280c"
down_revision = "c590183ce0c5"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "parking_visits", sa.Column("entry_pricing", sa.String(7), nullable=True)
    )
    op.create_check_constraint(
        "valid_entry_pricing",
        "parking_visits",
        "entry_pricing IN ('regular', 'member')",
    )


def downgrade():
    op.execute("LOCK TABLE parking_visits IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$ BEGIN
            IF EXISTS (SELECT 1 FROM parking_visits WHERE entry_pricing IS NOT NULL) THEN
                RAISE EXCEPTION 'Cannot drop parking visit history for entry pricing. Restore a verified backup.';
            END IF;
        END $$;
    """)
    op.drop_constraint("valid_entry_pricing", "parking_visits", type_="check")
    op.drop_column("parking_visits", "entry_pricing")
