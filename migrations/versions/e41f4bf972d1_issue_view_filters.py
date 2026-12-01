"""Мультивыбор проектов и окружений в представлениях Issues."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "e41f4bf972d1"
down_revision = "d3b7f1a9c4e2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "issue_view_filters",
        sa.Column(
            "view_id",
            sa.BigInteger(),
            sa.ForeignKey("issue_views.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("project_slugs", JSONB(), nullable=False),
        sa.Column("environments", JSONB(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("issue_view_filters")
