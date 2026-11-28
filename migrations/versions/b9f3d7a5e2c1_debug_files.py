"""Отладочные файлы для нативной символикации."""

import sqlalchemy as sa
from alembic import op

revision = "b9f3d7a5e2c1"
down_revision = "a8e2c6f4d1b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "debug_files",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("project_id", sa.BigInteger(), nullable=False),
        sa.Column("debug_id", sa.Text(), nullable=False),
        sa.Column("arch", sa.Text(), nullable=False),
        sa.Column("file_format", sa.Text(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("size", sa.BigInteger(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("project_id", "debug_id", "arch"),
    )
    op.create_index("debug_files_project", "debug_files", ["project_id", "debug_id"])


def downgrade() -> None:
    op.drop_index("debug_files_project", table_name="debug_files")
    op.drop_table("debug_files")
