"""Пул SQLAlchemy и компактные операции над результатами Core."""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from errata.core.settings import Settings

def create_db(settings: Settings):
    engine = create_async_engine(settings.DATABASE_URL, pool_size=settings.DB_POOL_SIZE, max_overflow=2, pool_pre_ping=True)
    return engine, async_sessionmaker(engine, expire_on_commit=False)

async def rows(session: AsyncSession, sql: str, **params):
    return [dict(row) for row in (await session.execute(text(sql), params)).mappings()]

async def one(session: AsyncSession, sql: str, **params):
    result = await rows(session, sql, **params)
    return result[0] if result else None

async def execute(session: AsyncSession, sql: str, **params):
    return await session.execute(text(sql), params)
