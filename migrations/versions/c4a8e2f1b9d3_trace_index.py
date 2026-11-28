"""Индекс для поиска транзакций по trace_id."""

from alembic import op

revision = "c4a8e2f1b9d3"
down_revision = "7f2c9d1e4b6a"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("transactions_trace", "transactions", ["trace_id"])


def downgrade() -> None:
    op.drop_index("transactions_trace", table_name="transactions")
