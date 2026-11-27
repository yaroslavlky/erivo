"""Кэш ключей с single-flight; загрузчик инъецируется снаружи."""
import asyncio
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Awaitable, Callable
from urllib.parse import urlsplit

@dataclass(frozen=True, slots=True)
class ProjectKey:
    project_id: int
    active: bool
    count: int = 0
    window: int = 60
    settings: dict = field(default_factory=dict)

class ProjectKeyCache:
    def __init__(self, loader: Callable[[int,str],Awaitable[ProjectKey|None]], maxsize: int=20000):
        self.loader = loader
        self.maxsize = maxsize
        self.values = OrderedDict()
        self.inflight: dict[tuple[int,str], asyncio.Task] = {}

    async def get(self, pid: int, key: str) -> ProjectKey | None:
        cache_key = (pid,key)
        cached = self.values.get(cache_key)
        if cached and cached[0] > time.monotonic():
            self.values.move_to_end(cache_key)
            return cached[1]
        if cache_key not in self.inflight:
            self.inflight[cache_key] = asyncio.create_task(self._load(cache_key))
        return await asyncio.shield(self.inflight[cache_key])

    async def _load(self, key: tuple[int,str]):
        try:
            value = await self.loader(*key)
            self.values[key] = (time.monotonic()+(45 if value else 30),value)
            self.values.move_to_end(key)
            while len(self.values)>self.maxsize: self.values.popitem(last=False)
            return value
        finally:
            self.inflight.pop(key,None)

    def invalidate(self, pid: int):
        for key in list(self.values):
            if key[0]==pid: self.values.pop(key,None)

def public_key(header: str, query: str | None, dsn: str | None) -> str | None:
    if header.lower().startswith('sentry '):
        for part in header[7:].split(','):
            name, _, value = part.strip().partition('=')
            if name=='sentry_key' and value: return value.strip()
    if query: return query
    if dsn:
        try: return urlsplit(dsn).username
        except ValueError: return None
    return None
