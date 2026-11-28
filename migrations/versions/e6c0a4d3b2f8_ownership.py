"""Правила автоназначения issues."""

import sqlalchemy as sa
from alembic import op

revision = "e6c0a4d3b2f8"
down_revision = "d5b9f3c2a1e7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ownership_rules",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.BigInteger(), nullable=False),
        sa.Column("matcher", sa.Text(), nullable=False),
        sa.Column("pattern", sa.Text(), nullable=False),
        sa.Column("assignee_user_id", sa.BigInteger(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["assignee_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ownership_rules_project", "ownership_rules", ["project_id", "id"])


def downgrade() -> None:
    op.drop_index("ownership_rules_project", table_name="ownership_rules")
    op.drop_table("ownership_rules")
