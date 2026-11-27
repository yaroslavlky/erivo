"""Alembic и схема Procrastinate отдельным шагом."""
import asyncio
from alembic import command
from alembic.config import Config
from errata.core.settings import Settings
from errata.core.container import Container
from errata.tasks.jobs import create_jobs
async def migrate_queue():
    c=Container(Settings()); jobs,_=create_jobs(c,False)
    try:
        async with jobs.open_async():
            async with c.sessions() as db:
                from errata.core.db import one
                exists=await one(db,"SELECT to_regclass('procrastinate_jobs') AS name")
            if not exists['name']: await jobs.schema_manager.apply_schema_async()
    finally: await c.engine.dispose(); await c.redis.aclose()
def main():
    command.upgrade(Config('alembic.ini'),'head'); asyncio.run(migrate_queue())
if __name__=='__main__': main()
