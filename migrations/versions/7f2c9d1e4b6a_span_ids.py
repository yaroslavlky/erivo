"""span ids as sentry hex strings"""

import sqlalchemy as sa
from alembic import op

revision = "7f2c9d1e4b6a"
down_revision = "91738eb274a1"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        "transactions",
        "span_id",
        existing_type=sa.UUID(),
        type_=sa.Text(),
        postgresql_using="span_id::text",
    )
    op.alter_column(
        "transactions",
        "parent_span_id",
        existing_type=sa.UUID(),
        type_=sa.Text(),
        postgresql_using="parent_span_id::text",
    )
    op.alter_column(
        "logs",
        "span_id",
        existing_type=sa.UUID(),
        type_=sa.Text(),
        postgresql_using="span_id::text",
    )


def downgrade():
    op.alter_column(
        "transactions",
        "span_id",
        existing_type=sa.Text(),
        type_=sa.UUID(),
        postgresql_using="span_id::uuid",
    )
    op.alter_column(
        "transactions",
        "parent_span_id",
        existing_type=sa.Text(),
        type_=sa.UUID(),
        postgresql_using="parent_span_id::uuid",
    )
    op.alter_column(
        "logs",
        "span_id",
        existing_type=sa.Text(),
        type_=sa.UUID(),
        postgresql_using="span_id::uuid",
    )
