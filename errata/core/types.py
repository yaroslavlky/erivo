"""Типы SQLAlchemy, совместимые c PostgreSQL и SQLite."""

from typing import Any

from sqlalchemy import JSON, BigInteger, Integer, Text, Uuid
from sqlalchemy.dialects import postgresql
from sqlalchemy.types import TypeEngine


def json_type() -> TypeEngine[Any]:
    return JSON().with_variant(postgresql.JSONB, "postgresql")


def uuid_type() -> TypeEngine[Any]:
    return Uuid().with_variant(postgresql.UUID(as_uuid=True), "postgresql")


def text_array_type() -> TypeEngine[Any]:
    return JSON().with_variant(postgresql.ARRAY(Text), "postgresql")


def bigint_pk_type() -> TypeEngine[Any]:
    return BigInteger().with_variant(Integer, "sqlite")
