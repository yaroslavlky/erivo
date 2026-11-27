"""Транзакционные массовые операции. Блокировки проектов берутся по возрастанию id."""
from collections import defaultdict, Counter
from sqlalchemy import text
import orjson
from errata.core.db import execute, rows, one
from errata.domains.pipeline.sampling import allowed_count

async def reserve_events(db, events):
    if not events: return []
    # Журнал защищает и несохранённые payload; транзакция откатывает receipt вместе с агрегатами.
    raw=await (await db.connection()).get_raw_connection()
    driver=raw.driver_connection
    await driver.execute('CREATE TEMP TABLE incoming_receipts(project_id bigint,event_id uuid,received_at timestamptz) ON COMMIT DROP')
    await driver.copy_records_to_table('incoming_receipts',records=[(e.entry.project_id,e.event_id,e.received) for e in events])
    accepted=await driver.fetch('INSERT INTO event_receipts SELECT DISTINCT ON(project_id,event_id) project_id,event_id,received_at FROM incoming_receipts ORDER BY project_id,event_id,received_at ON CONFLICT DO NOTHING RETURNING project_id,event_id')
    keys={(r['project_id'],r['event_id']) for r in accepted}; result=[]
    for e in events:
        key=(e.entry.project_id,e.event_id)
        if key in keys: result.append(e); keys.remove(key)
    return result

async def lock_projects(db, events):
    ids=sorted({e.entry.project_id for e in events})
    return {r['id']:r for r in await rows(db,'SELECT * FROM projects WHERE id=ANY(:ids) ORDER BY id FOR UPDATE',ids=ids)}

async def resolve_issues(db, events, projects, cache):
    grouped=defaultdict(list)
    for e in events: grouped[(e.entry.project_id,e.group.hash)].append(e)
    result={}; new=set()
    for (pid,digest), group in sorted(grouped.items()):
        issue_id=cache.get((pid,digest))
        issue=await one(db,'SELECT id,status FROM issues WHERE id=:id AND project_id=:p',id=issue_id,p=pid) if issue_id else None
        if not issue: issue=await one(db,'SELECT i.id,i.status FROM issue_fingerprints f JOIN issues i ON i.id=f.issue_id WHERE f.project_id=:p AND f.hash=:h',p=pid,h=digest)
        if not issue:
            e=group[0]; g=e.group
            counter=await one(db,'UPDATE projects SET issue_counter=issue_counter+1 WHERE id=:p RETURNING issue_counter',p=pid)
            issue=await one(db,'INSERT INTO issues(project_id,short_id,title,culprit,level,platform,type,metadata,first_seen,last_seen,first_release,last_release) VALUES(:p,:s,:t,:c,:l,:pl,:ty,CAST(:m AS jsonb),:f,:f,:r,:r) RETURNING id,status',p=pid,s=counter['issue_counter'],t=g.title,c=g.culprit,l=e.level,pl=e.platform,ty=g.type,m=orjson.dumps(g.metadata).decode(),f=e.timestamp,r=e.release)
            await execute(db,'INSERT INTO issue_fingerprints VALUES(:p,:h,:i)',p=pid,h=digest,i=issue['id'])
            new.add(issue['id'])
        result[(pid,digest)]=issue['id']
    return result,new

async def persist_aggregates(db, groups, new, projects, settings):
    records=[]; changes=[]
    for issue_id, events in sorted(groups.items()):
        latest=max(events,key=lambda e:e.timestamp); first=min(e.timestamp for e in events)
        issue=await one(db,"UPDATE issues SET times_seen=times_seen+:n,first_seen=LEAST(first_seen,:first),last_seen=GREATEST(last_seen,:last),level=CASE WHEN :last>=last_seen THEN :level ELSE level END,last_release=CASE WHEN :last>=last_seen THEN COALESCE(:release,last_release) ELSE last_release END WHERE id=:i RETURNING status",n=len(events),first=first,last=latest.timestamp,level=latest.level,release=latest.release,i=issue_id)
        kind=None
        if issue_id in new: kind='new_issue'
        elif issue['status']=='resolved':
            await execute(db,"UPDATE issues SET status='unresolved',resolved_in_release=NULL WHERE id=:i AND status='resolved'",i=issue_id); kind='regression'
        if kind: await execute(db,'INSERT INTO notification_outbox(project_id,issue_id,kind) VALUES(:p,:i,:k)',p=latest.entry.project_id,i=issue_id,k=kind)
        changes.append({'id':str(issue_id),'projectId':str(latest.entry.project_id),'type':'issue.created' if issue_id in new else 'issue.updated','count':len(events)})
        await persist_tags(db,issue_id,events,settings.TAG_VALUES_PER_KEY_CAP)
        buckets=Counter(e.hour for e in events)
        for hour,count in sorted(buckets.items()):
            await execute(db,'INSERT INTO issue_stat_buckets VALUES(:i,:h,:n) ON CONFLICT(issue_id,bucket) DO UPDATE SET count=issue_stat_buckets.count+excluded.count',i=issue_id,h=hour,n=count)
        # Часовые счётчики хранятся в PostgreSQL: точность при rollback и рестарте.
        by_hour=defaultdict(list)
        for e in events: by_hour[e.receive_hour].append(e)
        limit=int(projects[latest.entry.project_id]['settings'].get('store_per_issue_hourly',settings.STORE_PER_ISSUE_HOURLY)) if isinstance(projects[latest.entry.project_id]['settings'],dict) else int(orjson.loads(projects[latest.entry.project_id]['settings']).get('store_per_issue_hourly',settings.STORE_PER_ISSUE_HOURLY))
        for hour,items in sorted(by_hour.items()):
            previous=await one(db,'SELECT count(*) AS n FROM events WHERE issue_id=:i AND received_at>=:h AND received_at<:h+interval \'1 hour\'',i=issue_id,h=hour)
            count=allowed_count(previous['n'],len(items),limit,issue_id in new and not any(r[3]==issue_id for r in records))
            for e in items[:count]: records.append((e.event_id,e.received,e.entry.project_id,issue_id,e.timestamp,e.level,e.platform,e.release,e.environment,e.transaction,e.group.title,e.user_key,e.payload))
    return records,changes

async def persist_tags(db, issue_id, events, cap):
    values=defaultdict(list)
    for e in events:
        for key,value in e.tags.items(): values[(key,value)].append(e.timestamp)
    existing=await rows(db,'SELECT key,value FROM issue_tag_values WHERE issue_id=:i',i=issue_id)
    known={(r['key'],r['value']) for r in existing}; counts=Counter(k for k,v in known)
    for (key,value),times in sorted(values.items()):
        if (key,value) not in known:
            if counts[key]>=cap: continue
            counts[key]+=1
        await execute(db,'INSERT INTO issue_tag_values VALUES(:i,:k,:v,:n,:f,:l) ON CONFLICT(issue_id,key,value) DO UPDATE SET count=issue_tag_values.count+excluded.count,first_seen=LEAST(issue_tag_values.first_seen,excluded.first_seen),last_seen=GREATEST(issue_tag_values.last_seen,excluded.last_seen)',i=issue_id,k=key,v=value,n=len(times),f=min(times),l=max(times))

async def copy_events(db,records):
    if not records: return
    raw=await (await db.connection()).get_raw_connection()
    await raw.driver_connection.copy_records_to_table('events',records=records,columns=['event_id','received_at','project_id','issue_id','timestamp','level','platform','release','environment','transaction','title','user_key','payload'])

async def persist_releases_outcomes(db, events, projects):
    releases={(projects[e.entry.project_id]['organization_id'],e.release,e.entry.project_id) for e in events if e.release}
    for org,version,pid in sorted(releases):
        await execute(db,'INSERT INTO releases(organization_id,version) VALUES(:o,:v) ON CONFLICT DO NOTHING',o=org,v=version)
        await execute(db,'INSERT INTO release_projects SELECT id,:p FROM releases WHERE organization_id=:o AND version=:v ON CONFLICT DO NOTHING',o=org,v=version,p=pid)
    counts=Counter((e.entry.project_id,e.receive_hour) for e in events)
    for (pid,hour),count in sorted(counts.items()):
        await execute(db,"INSERT INTO outcomes VALUES(:p,:h,'error','accepted','',:n) ON CONFLICT(project_id,bucket,category,outcome,reason) DO UPDATE SET count=outcomes.count+excluded.count",p=pid,h=hour,n=count)
