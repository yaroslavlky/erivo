"""Сохранённые дашборды организации."""

from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Text, func, text
from sqlalchemy.orm import Mapped, mapped_column

from errata.core.db import Base
from errata.core.types import bigint_pk_type, json_type


class Dashboard(Base):
    __tablename__ = "dashboards"
    __table_args__ = (Index("dashboards_org", "organization_id", "name"),)

    id: Mapped[int] = mapped_column(bigint_pk_type(), primary_key=True)
    organization_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("organizations.id", ondelete="CASCADE"),
    )
    user_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
    )
    name: Mapped[str] = mapped_column(Text)
    widgets: Mapped[list[dict[str, Any]]] = mapped_column(
        json_type(),
        default=list,
        server_default=text("'[]'"),
    )
    shared: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )
