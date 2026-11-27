"""Outbox, журнал доставок и частотные правила."""
import asyncio
import time
import logging
import orjson
from errata.core.db import rows,one,execute
from errata.domains.alerts.channels import channel
log=logging.getLogger(__name__)

async def matches(db,rule,event):
    filters=rule['filters']
    if filters.get('level') and filters['level']!=event.get('level'): return False
    tags=dict(filters.get('tags',{}))
    if filters.get('environment'): tags['environment']=filters['environment']
    for k,v in tags.items():
        if not await one(db,'SELECT 1 FROM issue_tag_values WHERE issue_id=:i AND key=:k AND value=:v',i=event['issue_id'],k=k,v=v): return False
    return True

async def dispatch_outbox(c,task):
    async with c.sessions.begin() as db:
        events=await rows(db,'SELECT n.*,i.title,i.level,i.status FROM notification_outbox n LEFT JOIN issues i ON i.id=n.issue_id WHERE n.processed_at IS NULL ORDER BY n.id LIMIT 100 FOR UPDATE OF n SKIP LOCKED')
        for event in events:
            rules=await rows(db,'SELECT * FROM alert_rules WHERE project_id=:p AND kind=:k AND is_active',p=event['project_id'],k=event['kind'])
            for rule in rules:
                if event['status']=='ignored' or not await matches(db,rule,event): continue
                key=f"alert:cooldown:{rule['id']}:{event['issue_id'] or 0}"
                if not await c.redis.set(key,'1',nx=True,ex=rule['cooldown']): continue
                payload={k:event[k] for k in ('id','project_id','issue_id','kind','title','level')}
                for index,_ in enumerate(rule['actions']):
                    await execute(db,'INSERT INTO alert_deliveries(rule_id,outbox_id,action_index,payload) VALUES(:r,:o,:i,CAST(:p AS jsonb)) ON CONFLICT DO NOTHING',r=rule['id'],o=event['id'],i=index,p=orjson.dumps(payload).decode())
            await execute(db,'UPDATE notification_outbox SET processed_at=now() WHERE id=:i',i=event['id'])
    # Pending records are durable even if defer fails. Queue lock deduplicates concurrent dispatchers.
    async with c.sessions() as db: pending=await rows(db,"SELECT id FROM alert_deliveries WHERE status='pending' ORDER BY id LIMIT 100")
    for row in pending:
        try: await task.configure(queueing_lock=f"delivery:{row['id']}").defer_async(delivery_id=row['id'])
        except Exception as exc:
            if type(exc).__name__!='AlreadyEnqueued': raise

async def deliver(c,delivery_id):
    async with c.sessions.begin() as db:
        record=await one(db,"SELECT d.*,r.actions FROM alert_deliveries d JOIN alert_rules r ON r.id=d.rule_id WHERE d.id=:i AND d.status='pending' FOR UPDATE OF d",i=delivery_id)
        if not record: return
        await execute(db,'UPDATE alert_deliveries SET attempts=attempts+1 WHERE id=:i',i=delivery_id)
    try:
        await channel(c.settings,record['actions'][record['action_index']]).send(record['payload'])
    except Exception as exc:
        async with c.sessions.begin() as db:
            await execute(db,"UPDATE alert_deliveries SET error=:e,status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'pending' END WHERE id=:i",e=type(exc).__name__,i=delivery_id)
        raise
    async with c.sessions.begin() as db: await execute(db,"UPDATE alert_deliveries SET status='sent',error=NULL WHERE id=:i",i=delivery_id)

async def check_frequency(c):
    async with c.sessions() as db: rules=await rows(db,"SELECT * FROM alert_rules WHERE kind='event_frequency' AND is_active")
    now=int(time.time()//60)
    for rule in rules:
        pid=rule['project_id']; project_wide=rule['filters'].get('scope')=='project'
        ids=[None] if project_wide else [int(x) for x in await c.redis.smembers(f'freq:active:{pid}')]
        for issue_id in ids:
            prefix=f'freq:project:{pid}' if project_wide else f'freq:issue:{issue_id}'
            keys=[f'{prefix}:{m}' for m in range(now-rule['window_minutes']+1,now+1)]
            if sum(int(x or 0) for x in await c.redis.mget(keys))<rule['threshold']: continue
            if not await c.redis.set(f"freq:trigger:{rule['id']}:{issue_id or 0}",'1',nx=True,ex=max(60,rule['cooldown'])): continue
            async with c.sessions.begin() as db:
                await execute(db,"INSERT INTO notification_outbox(project_id,issue_id,kind) SELECT :p,:i,'event_frequency' WHERE :i IS NULL OR EXISTS(SELECT 1 FROM issues WHERE id=:i AND status!='ignored')",p=pid,i=issue_id)
