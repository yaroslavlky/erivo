"""Ежедневные UTC partitions и ограниченная retention очистка."""
from datetime import datetime,UTC,timedelta,date
import re
from errata.core.db import rows,execute
PARTITION=re.compile(r'^events_(\d{8})$')
def partition_name(day:date)->str: return 'events_'+day.strftime('%Y%m%d')
def partition_days(today:date,ahead:int): return [today+timedelta(days=i) for i in range(-1,ahead+1)]
class PartitionManager:
    def __init__(self,c): self.c=c
    async def maintain(self):
        today=datetime.now(UTC).date(); cutoff=today-timedelta(days=self.c.settings.EVENT_RETENTION_DAYS)
        async with self.c.sessions.begin() as db:
            await execute(db,'SELECT pg_advisory_xact_lock(850123)')
            for day in partition_days(today,self.c.settings.PARTITION_AHEAD_DAYS):
                name=partition_name(day); end=day+timedelta(days=1)
                # Имена и границы вычисляются только из date, пользовательских строк здесь нет.
                await execute(db,f"CREATE TABLE IF NOT EXISTS {name} PARTITION OF events FOR VALUES FROM ('{day} 00:00:00+00') TO ('{end} 00:00:00+00')")
            names=await rows(db,"SELECT c.relname AS name FROM pg_inherits i JOIN pg_class c ON c.oid=i.inhrelid WHERE i.inhparent='events'::regclass")
            for row in names:
                m=PARTITION.fullmatch(row['name'])
                if m and datetime.strptime(m[1],'%Y%m%d').date()<cutoff: await execute(db,'DROP TABLE '+row['name'])
    async def cleanup(self):
        now=datetime.now(UTC); event_cutoff=now-timedelta(days=self.c.settings.EVENT_RETENTION_DAYS); issue_cutoff=now-timedelta(days=self.c.settings.ISSUE_RETENTION_DAYS)
        async with self.c.sessions.begin() as db:
            for table,field,cutoff in [('event_receipts','received_at',event_cutoff),('issue_stat_buckets','bucket',event_cutoff),('outcomes','bucket',event_cutoff),('issues','last_seen',issue_cutoff),('alert_deliveries','created_at',issue_cutoff),('notification_outbox','processed_at',issue_cutoff)]:
                await execute(db,f'DELETE FROM {table} WHERE ctid IN (SELECT ctid FROM {table} WHERE {field}<:cutoff LIMIT 1000 FOR UPDATE SKIP LOCKED)',cutoff=cutoff)
