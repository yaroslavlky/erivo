"""Procrastinate: отдельный psycopg pool, периодика и ретраи доставок."""
import asyncio
import logging
from sqlalchemy.engine import make_url
from procrastinate import App,PsycopgConnector,RetryStrategy
from errata.core.db import execute
from errata.domains.alerts.service import deliver,dispatch_outbox,check_frequency
from errata.domains.events.partitions import PartitionManager
log=logging.getLogger(__name__)

def create_jobs(c,periodic:bool):
    conninfo=make_url(c.settings.DATABASE_URL).set(drivername='postgresql').render_as_string(hide_password=False)
    app=App(connector=PsycopgConnector(conninfo=conninfo,min_size=1,max_size=3))
    @app.task(name='alerts.deliver',queue='notifications',retry=RetryStrategy(max_attempts=5,exponential_wait=2))
    async def deliver_task(delivery_id:int): await deliver(c,delivery_id)
    @app.task(name='maintenance.partitions',queue='maintenance')
    async def partitions(timestamp:int=0): await PartitionManager(c).maintain()
    @app.task(name='maintenance.retention',queue='maintenance')
    async def retention(timestamp:int=0): await PartitionManager(c).cleanup()
    @app.task(name='issues.user_counts',queue='maintenance')
    async def user_counts(timestamp:int=0):
        # SPOP before PFCOUNT: concurrent PFADD will mark the issue dirty again.
        ids=await c.redis.spop('users:dirty',1000)
        try:
            async with c.sessions.begin() as db:
                for identifier in ids:
                    count=await c.redis.pfcount(f'users:{int(identifier)}')
                    await execute(db,'UPDATE issues SET user_count=:n WHERE id=:i',n=count,i=int(identifier))
        except Exception:
            if ids: await c.redis.sadd('users:dirty',*ids)
            raise
    @app.task(name='alerts.frequency',queue='maintenance')
    async def frequency(timestamp:int=0): await check_frequency(c)
    # Procrastinate periodic scheduler runs in its worker; only beat registers periodic definitions.
    if periodic:
        app.periodic(cron='0 * * * *')(partitions)
        app.periodic(cron='*/5 * * * *')(retention)
        app.periodic(cron='* * * * *')(user_counts)
        app.periodic(cron='* * * * *')(frequency)
    return app,deliver_task

async def outbox_loop(c,task,stop):
    while not stop.is_set():
        try: await dispatch_outbox(c,task); await c.outcomes.drain(c.sessions)
        except Exception: log.exception('outbox_cycle_failed')
        try: await asyncio.wait_for(stop.wait(),5)
        except TimeoutError: continue
