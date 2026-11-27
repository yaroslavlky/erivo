"""Бинарный клиент Streams."""
from redis.asyncio import Redis

def create_valkey(url: str) -> Redis:
    return Redis.from_url(url, decode_responses=False, health_check_interval=30)
