"""Оркестрация транзакции и восстановление Streams."""
import asyncio
import logging
import time
from collections import defaultdict
from datetime import datetime, UTC
from hashlib import sha256
import orjson
from cachetools import LRUCache
from errata.core.db import execute
from errata.domains.pipeline.normalize import normalize
from errata.domains.pipeline import repository as repo

log=logging.getLogger(__name__)

class IngestPipelineService:
    def __init__(self,c):
        self.c=c; self.cache=LRUCache(maxsize=c.settings.FINGERPRINT_CACHE_SIZE)

    async def persist_batch(self,batch):
        """Сохраняет пачку атомарно. Receipt защищает счётчики до истечения retention.
        Ошибка SQL откатывает всю пачку; сбой Redis после commit не откатывает данные."""
        events=[]; attachments=[]
        for entry in batch:
            if entry.type=='attachment':
                key=f'attachments/{entry.project_id}/{entry.event_id}/{sha256(entry.payload).hexdigest()}'
                await self.c.storage.put(key,entry.payload); attachments.append((entry,key))
            else:
                payload=await self.c.symbolicator.symbolicate(entry)
                events.append(await asyncio.to_thread(normalize,entry,payload))
        async with self.c.sessions.begin() as db:
            projects=await repo.lock_projects(db,events)
            events=await repo.reserve_events(db,[e for e in events if e.entry.project_id in projects])
            mapping,new=await repo.resolve_issues(db,events,projects,self.cache)
            groups=defaultdict(list)
            for e in events: groups[mapping[(e.entry.project_id,e.group.hash)]].append(e)
            records,changes=await repo.persist_aggregates(db,groups,new,projects,self.c.settings)
            await repo.copy_events(db,records)
            await repo.persist_releases_outcomes(db,events,projects)
            for entry,key in attachments:
                await execute(db,'INSERT INTO attachments SELECT :p,:e,:s,:n,:k,:size WHERE EXISTS(SELECT 1 FROM projects WHERE id=:p) ON CONFLICT DO NOTHING',p=entry.project_id,e=__import__('uuid').UUID(entry.event_id),s=entry.stream_id,n=entry.filename,k=key,size=len(entry.payload))
        self.cache.update(mapping)
        try: await self.after_commit(groups,changes,projects)
        except Exception: log.exception('post_commit_side_effect_failed')

    async def after_commit(self,groups,changes,projects):
        minute=int(time.time()//60)
        by_org=defaultdict(list)
        async with self.c.redis.pipeline(transaction=False) as pipe:
            for issue_id,events in groups.items():
                users={e.user_key for e in events if e.user_key}
                if users: pipe.pfadd(f'users:{issue_id}',*users); pipe.sadd('users:dirty',issue_id)
                pid=events[0].entry.project_id
                for key in (f'freq:issue:{issue_id}:{minute}',f'freq:project:{pid}:{minute}'):
                    pipe.incrby(key,len(events)); pipe.expire(key,7200)
                pipe.sadd(f'freq:active:{pid}',issue_id); pipe.expire(f'freq:active:{pid}',7200)
            for change in changes:
                org=projects[int(change['projectId'])]['organization_id']; by_org[org].append(change)
            for org,items in by_org.items(): pipe.publish(f'live:{org}',orjson.dumps({'type':'batch','issues':items}))
            await pipe.execute()

    async def process(self,batch):
        if not batch: return
        for attempt in range(2):
            try: await self.persist_batch(batch); break
            except Exception as exc:
                if attempt==0: await asyncio.sleep(.05); continue
                log.exception('batch_failed')
                if len(batch)>1:
                    middle=len(batch)//2; await self.process(batch[:middle]); await self.process(batch[middle:])
                else: await self.c.buffer.dead(batch[0],type(exc).__name__,2)
                return
        await self.c.buffer.ack(batch)

    async def run(self,stop):
        last_claim=0.; s=self.c.settings
        while not stop.is_set():
            try:
                if time.monotonic()-last_claim>=30:
                    await self.process(await self.c.buffer.reclaim(s.PIPELINE_BATCH_SIZE,s.PIPELINE_MAX_DELIVERIES)); last_claim=time.monotonic()
                batch=await self.c.buffer.take(s.PIPELINE_BATCH_SIZE,s.PIPELINE_BATCH_MAX_WAIT_MS)
                await self.process(batch)
            except Exception:
                log.exception('pipeline_loop_failed'); await asyncio.sleep(1)
