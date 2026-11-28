"""Асинхронный клиент Valkey."""

from typing import cast

from fakeredis.aioredis import FakeRedis
from redis.asyncio import Redis


def create_valkey(url: str) -> Redis:
    if not url:
        return cast(Redis, FakeRedis(decode_responses=False))
    return Redis.from_url(url, decode_responses=False)
