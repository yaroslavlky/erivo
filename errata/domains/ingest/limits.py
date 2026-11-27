"""Локальные token buckets и распределённые квоты."""
import time
from collections import OrderedDict
from datetime import datetime, UTC
from errata.domains.ingest.auth import ProjectKey

class RateLimiter:
    def __init__(self, redis): self.redis=redis; self.buckets=OrderedDict()
    def local(self, key: str, config: ProjectKey, count: int) -> int:
        if not config.count: return 0
        now=time.monotonic(); tokens,last=self.buckets.get(key,(config.count,now))
        tokens=min(config.count,tokens+(now-last)*config.count/max(1,config.window))
        allowed=tokens>=count
        self.buckets[key]=(tokens-count if allowed else tokens,now)
        self.buckets.move_to_end(key)
        if len(self.buckets)>20000: self.buckets.popitem(last=False)
        return 0 if allowed else max(1,config.window)
    async def quota(self, config: ProjectKey, count: int) -> int:
        now=datetime.now(UTC)
        limits=[('daily_quota',now.strftime('%Y%m%d'),86400),('monthly_quota',now.strftime('%Y%m'),2678400),('spike_per_minute',now.strftime('%Y%m%d%H%M'),60)]
        for name,period,ttl in limits:
            limit=int(config.settings.get(name,0))
            if limit:
                key=f'quota:{config.project_id}:{name}:{period}'
                result=await self.redis.eval("local n=redis.call('INCRBY',KEYS[1],ARGV[1]); if n==tonumber(ARGV[1]) then redis.call('EXPIRE',KEYS[1],ARGV[2]) end; return n",1,key,count,ttl)
                if result>limit: return ttl if ttl==60 else 60
        return 0
