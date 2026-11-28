"""Активные uptime-мониторы."""

import sqlalchemy as sa
from alembic import op

revision = "d3b7f1a9c4e2"
down_revision = "c1a4e7f9b3d2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "uptime_monitors",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.BigInteger(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("interval_seconds", sa.Integer(), nullable=False),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False),
        sa.Column("expected_status", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("last_checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_status", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("project_id", "slug"),
    )
    op.create_index("uptime_monitors_due", "uptime_monitors", ["is_active", "last_checked_at"])


def downgrade() -> None:
    op.drop_index("uptime_monitors_due", table_name="uptime_monitors")
    op.drop_table("uptime_monitors")
