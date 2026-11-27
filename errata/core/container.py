"""Явная сборка зависимостей и общий pubsub fanout."""
import asyncio
import logging
import os
import socket
from uuid import uuid4
from collections import defaultdict
from contextlib import asynccontextmanager
import orjson
from errata.core.db import create_db
from errata.core.valkey import create_valkey
from errata.domains.ingest.auth import ProjectKeyCache
from errata.domains.ingest.buffer import ValkeyStreamBuffer
from errata.domains.ingest.limits import RateLimiter
from errata.domains.projects.service import load_key
from errata.domains.outcomes.service import Outcomes
from errata.domains.events.storage import LocalStorage,S3Storage
from errata.domains.pipeline.symbolication import Symbolicator
from errata.domains.pipeline.service import IngestPipelineService
from errata.tasks.jobs import create_jobs,outbox_loop
log=logging.getLogger(__name__)
class Container:
    def __init__(self,settings):
        self.settings=settings; self.engine,self.sessions=create_db(settings); self.redis=create_valkey(settings.VALKEY_URL)
        self.keys=ProjectKeyCache(lambda pid,key:load_key(self.sessions,pid,key)); self.limiter=RateLimiter(self.redis)
        self.buffer=ValkeyStreamBuffer(self.redis,f'{socket.gethostname()}-{os.getpid()}-{uuid4().hex}',settings.INGEST_BUFFER_HIGH_WATERMARK)
        self.outcomes=Outcomes(self.redis); self.storage=LocalStorage(settings.FILE_STORAGE_PATH) if settings.FILE_STORAGE=='local' else S3Storage(settings)
        self.symbolicator=Symbolicator(self); self.pipeline=IngestPipelineService(self); self.stop=asyncio.Event(); self.subscribers=defaultdict(set)
    async def pubsub_loop(self):
        while not self.stop.is_set():
            try:
                async with self.redis.pubsub() as pub:
                    await pub.subscribe('project:invalidate'); await pub.psubscribe('live:*')
                    while not self.stop.is_set():
                        message=await pub.get_message(ignore_subscribe_messages=True,timeout=1)
                        if not message: continue
                        channel=message['channel'].decode()
                        if channel=='project:invalidate': self.keys.invalidate(int(message['data']))
                        else:
                            org=int(channel.split(':')[1])
                            for queue in tuple(self.subscribers[org]):
                                if queue.full(): queue.get_nowait()
                                queue.put_nowait(message['data'])
            except Exception:
                log.exception('pubsub_failed'); await asyncio.sleep(1)
    async def flush_loop(self):
        while not self.stop.is_set():
            try: await self.outcomes.flush()
            except Exception: log.exception('outcomes_flush_failed')
            try: await asyncio.wait_for(self.stop.wait(),3)
            except TimeoutError: continue

@asynccontextmanager
async def running(settings):
    c=Container(settings); tasks=[]; jobs=None; worker=None
    try:
        await c.buffer.initialize()
        role=settings.SERVER_ROLE
        if role in ('api','all'):
            tasks.extend([asyncio.create_task(c.pubsub_loop()),asyncio.create_task(c.flush_loop())])
        if role in ('worker','beat','all'):
            jobs,delivery=create_jobs(c,role in ('beat','all')); await jobs.open_async()
            queues=['notifications','maintenance'] if role=='all' else ['maintenance'] if role=='beat' else ['notifications']
            worker=asyncio.create_task(jobs.run_worker_async(queues=queues,concurrency=3,install_signal_handlers=False))
        if role in ('worker','all'):
            tasks.extend([asyncio.create_task(c.pipeline.run(c.stop)),asyncio.create_task(outbox_loop(c,delivery,c.stop))])
        yield c
    finally:
        c.stop.set()
        if tasks: await asyncio.gather(*tasks,return_exceptions=True)
        try: await c.outcomes.flush()
        except Exception: log.exception('final_outcomes_flush_failed')
        if worker:
            worker.cancel(); await asyncio.gather(worker,return_exceptions=True)
        if jobs: await jobs.close_async()
        await c.redis.aclose(); await c.engine.dispose()
