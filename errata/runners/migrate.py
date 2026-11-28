"""Alembic и схема Procrastinate отдельным шагом."""

import asyncio

from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from errata.core.container import create_container
from errata.core.db import Database
from errata.core.settings import Settings
from errata.tasks.jobs import create_jobs


async def migrate_queue() -> None:
    settings = Settings()
    container = create_container(settings)
    try:
        database = await container.get(Database)
        jobs, _ = await create_jobs(container, False)
        async with jobs.open_async():
            async with database.session() as session:
                exists = await session.scalar(text("SELECT to_regclass('procrastinate_jobs')"))
            if exists is None:
                await jobs.schema_manager.apply_schema_async()
    finally:
        await container.close()


def main() -> None:
    settings = Settings()
    if settings.lite:
        asyncio.run(_create_sqlite_schema(settings))
        return
    asyncio.run(enable_duckdb(settings))
    command.upgrade(Config("alembic.ini"), "head")
    asyncio.run(migrate_queue())


async def enable_duckdb(settings: Settings) -> None:
    if settings.ANALYTICS_ENGINE != "duckdb":
        return
    engine = create_async_engine(settings.DATABASE_URL, isolation_level="AUTOCOMMIT")
    try:
        async with engine.connect() as connection:
            available = await connection.scalar(
                text("SELECT 1 FROM pg_available_extensions WHERE name = 'pg_duckdb'")
            )
            if available is None:
                raise RuntimeError("ANALYTICS_ENGINE=duckdb requires the pgduckdb PostgreSQL image")
            await connection.execute(text("CREATE EXTENSION IF NOT EXISTS pg_duckdb"))
    finally:
        await engine.dispose()


async def _create_sqlite_schema(settings: Settings) -> None:
    database = Database(settings)
    try:
        await database.create_schema()
    finally:
        await database.dispose()


if __name__ == "__main__":
    main()
