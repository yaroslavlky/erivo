"""Небольшие dialect-aware помощники для PostgreSQL и SQLite."""

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession


def is_sqlite(session: AsyncSession) -> bool:
    return session.get_bind().dialect.name == "sqlite"


def insert_for(session: AsyncSession, model: Any) -> Any:
    bind = session.get_bind()
    if bind.dialect.name == "sqlite":
        from sqlalchemy.dialects.sqlite import insert

        return insert(model)
    from sqlalchemy.dialects.postgresql import insert

    return insert(model)


def for_update(statement: Any, session: AsyncSession, **kwargs: Any) -> Any:
    bind = session.get_bind()
    if bind.dialect.name == "sqlite":
        return statement
    return statement.with_for_update(**kwargs)
