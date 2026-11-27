"""Локальные token buckets и распределённые квоты."""

import time
from collections import OrderedDict
from datetime import UTC, datetime

from redis.asyncio import Redis

from errata.domains.ingest.auth import ProjectKey


class RateLimiter:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis
        self._buckets: OrderedDict[str, tuple[float, float]] = OrderedDict()

    def local(self, key: str, config: ProjectKey, count: int) -> int:
        if not config.count:
            return 0
        now = time.monotonic()
        tokens, last = self._buckets.get(key, (float(config.count), now))
        tokens = min(
            float(config.count),
            tokens + (now - last) * config.count / max(1, config.window),
        )
        allowed = tokens >= count
        self._buckets[key] = (tokens - count if allowed else tokens, now)
        self._buckets.move_to_end(key)
        if len(self._buckets) > 20000:
            self._buckets.popitem(last=False)
        return 0 if allowed else max(1, config.window)

    async def quota(self, config: ProjectKey, count: int) -> int:
        now = datetime.now(UTC)
        limits = (
            ("daily_quota", now.strftime("%Y%m%d"), 86400),
            ("monthly_quota", now.strftime("%Y%m"), 2678400),
            ("spike_per_minute", now.strftime("%Y%m%d%H%M"), 60),
        )
        active = [
            (name, period, ttl, int(config.settings.get(name, 0))) for name, period, ttl in limits
        ]
        active = [item for item in active if item[3]]
        if not active:
            return 0

        script = (
            "local n=redis.call('INCRBY',KEYS[1],ARGV[1]); "
            "if n==tonumber(ARGV[1]) then redis.call('EXPIRE',KEYS[1],ARGV[2]) end; "
            "return n"
        )
        async with self._redis.pipeline(transaction=False) as pipe:
            for name, period, _ttl, _limit in active:
                key = f"quota:{config.project_id}:{name}:{period}"
                pipe.eval(script, 1, key, count, _ttl)
            results = await pipe.execute()

        for result, (_name, _period, ttl, limit) in zip(results, active, strict=True):
            if int(result) > limit:
                return ttl if ttl == 60 else 60
        return 0
