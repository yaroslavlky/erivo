"""Доставка at-least-once; атомарный enqueue и короткий dedup."""
import asyncio
import time
from dataclasses import dataclass
from typing import Protocol
from redis.asyncio import Redis
from redis.exceptions import ResponseError

STREAM='ingest:events'
GROUP='pipeline'
DEAD='ingest:dead'

@dataclass(frozen=True, slots=True)
class Entry:
    project_id: int
    type: str
    event_id: str
    received_ms: int
    ip: str
    payload: bytes
    filename: str = ''
    stream_id: str = ''

    def fields(self):
        return {'pid':self.project_id,'t':self.type,'eid':self.event_id,'rcv':self.received_ms,'ip':self.ip,'d':self.payload,'fn':self.filename}

    @classmethod
    def from_stream(cls, identifier: bytes, fields: dict):
        return cls(int(fields[b'pid']),fields[b't'].decode(),fields[b'eid'].decode(),int(fields[b'rcv']),fields[b'ip'].decode(),fields[b'd'],fields.get(b'fn',b'').decode(),identifier.decode())

class Full(Exception): ...
class EventBuffer(Protocol):
    async def put(self, entries: list[Entry]) -> bool: ...
    async def take(self, max_items: int, max_wait: int) -> list[Entry]: ...
    async def ack(self, entries: list[Entry]) -> None: ...
    async def stats(self) -> dict: ...

# Один round-trip: проверка длины, дедуп и запись конверта вместе.
ENQUEUE='''
if redis.call('EXISTS', KEYS[2]) == 1 then return 0 end
local n = tonumber(ARGV[1]); local len = redis.call('XLEN',KEYS[1])
if len+n > tonumber(ARGV[2]) then return -1 end
for i=1,n do
 local j=3+(i-1)*14
 redis.call('XADD',KEYS[1],'*',unpack(ARGV,j,j+13))
end
redis.call('SET',KEYS[2],'1','EX',600)
return 1
'''

class ValkeyStreamBuffer:
    def __init__(self, redis: Redis, consumer: str, watermark: int):
        self.redis=redis
        self.consumer=consumer
        self.watermark=watermark
        self.length=0
        self.claim_cursor='0-0'

    async def initialize(self):
        try: await self.redis.xgroup_create(STREAM,GROUP,id='0',mkstream=True)
        except ResponseError as exc:
            if 'BUSYGROUP' not in str(exc): raise

    async def put(self, entries: list[Entry]) -> bool:
        if not entries: return True
        args=[len(entries),self.watermark]
        for entry in entries:
            for key,value in entry.fields().items(): args.extend((key,value))
        first=entries[0]
        # Attachments in a standalone envelope must not be suppressed by the event dedup.
        key=f'dedup:ingest:{first.project_id}:{first.event_id}'
        if not any(e.type=='event' for e in entries):
            import hashlib
            key += ':'+hashlib.sha256(b''.join(e.payload for e in entries)).hexdigest()
        result=await self.redis.eval(ENQUEUE,2,STREAM,key,*args)
        if result==-1: raise Full()
        return bool(result)

    async def take(self, max_items: int, max_wait: int) -> list[Entry]:
        streams=await self.redis.xreadgroup(GROUP,self.consumer,{STREAM:'>'},count=max_items,block=max_wait)
        return [Entry.from_stream(i,f) for _,items in streams for i,f in items]

    async def reclaim(self, count: int, max_deliveries: int) -> list[Entry]:
        result=await self.redis.xautoclaim(STREAM,GROUP,self.consumer,60000,self.claim_cursor,count=count)
        self.claim_cursor=result[0]
        entries=[]
        for identifier,fields in result[1]:
            entry=Entry.from_stream(identifier,fields)
            pending=await self.redis.xpending_range(STREAM,GROUP,identifier,identifier,1)
            attempts=pending[0]['times_delivered'] if pending else 1
            if attempts>max_deliveries: await self.dead(entry,'max deliveries',attempts)
            else: entries.append(entry)
        return entries

    async def ack(self, entries: list[Entry]) -> None:
        if not entries: return
        ids=[e.stream_id for e in entries]
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.xack(STREAM,GROUP,*ids).xdel(STREAM,*ids)
            await pipe.execute()

    async def dead(self, entry: Entry, error: str, attempts: int=1):
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.xadd(DEAD,entry.fields()|{'error':error[:500],'attempts':attempts})
            pipe.xack(STREAM,GROUP,entry.stream_id).xdel(STREAM,entry.stream_id)
            await pipe.execute()

    async def stats(self) -> dict:
        length=await self.redis.xlen(STREAM)
        pending=await self.redis.xpending(STREAM,GROUP)
        oldest=await self.redis.xrange(STREAM,count=1)
        lag=max(0,int(time.time()*1000)-int(oldest[0][0].split(b'-')[0])) if oldest else 0
        return {'length':length,'pending':pending['pending'],'lag_ms':lag,'dead':await self.redis.xlen(DEAD)}

class InMemoryBuffer:
    def __init__(self): self.queue=asyncio.Queue(); self.ids=set()
    async def put(self, entries: list[Entry]) -> bool:
        if not entries: return True
        key=(entries[0].project_id,entries[0].event_id)
        if key in self.ids: return False
        self.ids.add(key)
        for entry in entries: self.queue.put_nowait(entry)
        return True
    async def take(self,max_items:int,max_wait:int) -> list[Entry]:
        try: entries=[await asyncio.wait_for(self.queue.get(),max_wait/1000)]
        except TimeoutError: return []
        while len(entries)<max_items and not self.queue.empty(): entries.append(self.queue.get_nowait())
        return entries
    async def ack(self,entries:list[Entry]) -> None:
        for _ in entries: self.queue.task_done()
    async def stats(self) -> dict: return {'length':self.queue.qsize()}
