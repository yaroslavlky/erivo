"""Пакетная запись локальных outcomes; worker забирает атомарно."""
import asyncio
from collections import Counter
from datetime import datetime, UTC
import orjson
from errata.core.db import execute

class Outcomes:
    def __init__(self, redis): self.redis=redis; self.counts=Counter()
    def add(self,pid,category,outcome,reason,count=1):
        hour=datetime.now(UTC).replace(minute=0,second=0,microsecond=0).isoformat()
        self.counts[(pid,hour,category,outcome,reason)]+=count
    async def flush(self):
        batch=self.counts; self.counts=Counter()
        if not batch: return
        try:
            async with self.redis.pipeline(transaction=True) as pipe:
                for key,count in batch.items(): pipe.hincrby('outcomes:pending',orjson.dumps(key),count)
                await pipe.execute()
        except Exception:
            self.counts.update(batch); raise
    async def drain(self,sessions):
        # RENAMENX позволяет повторить перенос после отказа DB.
        key='outcomes:processing'
        if not await self.redis.exists(key) and await self.redis.exists('outcomes:pending'):
            await self.redis.renamenx('outcomes:pending',key)
        batch=await self.redis.hgetall(key)
        if not batch: return
        async with sessions.begin() as db:
            for raw,count in batch.items():
                pid,hour,category,outcome,reason=orjson.loads(raw)
                await execute(db,'INSERT INTO outcomes VALUES (:p,:b,:c,:o,:r,:n) ON CONFLICT(project_id,bucket,category,outcome,reason) DO UPDATE SET count=outcomes.count+excluded.count',p=pid,b=datetime.fromisoformat(hour),c=category,o=outcome,r=reason,n=int(count))
        await self.redis.delete(key)
