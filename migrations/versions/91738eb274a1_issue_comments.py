"""issue comments"""

import sqlalchemy as sa
from alembic import op

revision = "91738eb274a1"
down_revision = "59f02e81a805"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "issue_comments",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("issue_id", sa.BigInteger(), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["issue_id"], ["issues.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "issue_comments_issue_created", "issue_comments", ["issue_id", "created_at"], unique=False
    )


def downgrade():
    op.drop_index("issue_comments_issue_created", table_name="issue_comments")
    op.drop_table("issue_comments")
