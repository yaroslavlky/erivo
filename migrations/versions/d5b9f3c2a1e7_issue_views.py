"""Сохранённые представления issues."""

import sqlalchemy as sa
from alembic import op

revision = "d5b9f3c2a1e7"
down_revision = "c4a8e2f1b9d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "issue_views",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("organization_id", sa.BigInteger(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("query", sa.Text(), nullable=False),
        sa.Column("sort", sa.Text(), server_default=sa.text("'date'"), nullable=False),
        sa.Column("period", sa.Text(), nullable=True),
        sa.Column("project_slug", sa.Text(), nullable=True),
        sa.Column("shared", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("issue_views_org", "issue_views", ["organization_id", "name"])


def downgrade() -> None:
    op.drop_index("issue_views_org", table_name="issue_views")
    op.drop_table("issue_views")
