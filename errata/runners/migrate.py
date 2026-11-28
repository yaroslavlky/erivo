"""Alembic и схема Procrastinate отдельным шагом."""

import asyncio

from alembic import command
from alembic.config import Config
from sqlalchemy import text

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
    command.upgrade(Config("alembic.ini"), "head")
    asyncio.run(migrate_queue())


async def _create_sqlite_schema(settings: Settings) -> None:
    database = Database(settings)
    try:
        await database.create_schema()
    finally:
        await database.dispose()


if __name__ == "__main__":
    main()
