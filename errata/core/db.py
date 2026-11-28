"""Пул SQLAlchemy, декларативная база и границы транзакций."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from errata.core.settings import Settings


class Base(DeclarativeBase):
    pass


def _least(*values: Any) -> Any:
    present = [value for value in values if value is not None]
    return min(present) if present else None


def _greatest(*values: Any) -> Any:
    present = [value for value in values if value is not None]
    return max(present) if present else None


class Database:
    def __init__(self, settings: Settings) -> None:
        sqlite = settings.lite
        options = (
            {"connect_args": {"timeout": 30}}
            if sqlite
            else {
                "pool_size": settings.DB_POOL_SIZE,
                "max_overflow": 2,
                "pool_pre_ping": True,
            }
        )
        self.engine = create_async_engine(settings.DATABASE_URL, **options)
        if sqlite:

            @event.listens_for(self.engine.sync_engine, "connect")
            def configure_sqlite(connection: Any, record: Any) -> None:
                connection.create_function("least", -1, _least, deterministic=True)
                connection.create_function("greatest", -1, _greatest, deterministic=True)
                cursor = connection.cursor()
                cursor.execute("PRAGMA journal_mode=WAL")
                cursor.execute("PRAGMA synchronous=NORMAL")
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.close()

        self.session_factory: async_sessionmaker[AsyncSession] = async_sessionmaker(
            self.engine,
            expire_on_commit=False,
        )

    @asynccontextmanager
    async def session(self) -> AsyncIterator[AsyncSession]:
        async with self.session_factory() as session:
            yield session

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[AsyncSession]:
        async with self.session_factory.begin() as session:
            yield session

    async def create_schema(self) -> None:
        from errata import models as registered_models

        _ = registered_models
        async with self.engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)

    async def dispose(self) -> None:
        await self.engine.dispose()
