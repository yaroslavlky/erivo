"""Keyset выборка issues, права и DTO."""
from datetime import datetime,UTC,timedelta
from collections import defaultdict
from sqlalchemy import select,table,column,tuple_
from errata.core.db import rows,one,execute
from errata.domains.identity.service import org_access
from errata.domains.issues.search import I,parse,compile_terms
from errata.api.pagination import decode,encode
from errata.api.errors import not_found,DomainError

async def issue_access(db,user,issue_id,org=None,write=False):
    row=await one(db,'SELECT i.*,p.slug AS project_slug,p.name AS project_name,p.organization_id FROM issues i JOIN projects p ON p.id=i.project_id WHERE i.id=:i',i=issue_id)
    if not row: raise not_found()
    o=await org_access(db,user,org if org else row['organization_id'],write=write)
    if o['id']!=row['organization_id']: raise not_found()
    return row

def issue_out(row,stats=None):
    return {'id':str(row['id']),'shortId':f"{row['project_slug'].upper()}-{row['short_id']}",'title':row['title'],'culprit':row['culprit'],'level':row['level'],'platform':row['platform'],'type':row['type'],'metadata':row['metadata'],'status':row['status'],'firstSeen':row['first_seen'],'lastSeen':row['last_seen'],'count':str(row['times_seen']),'userCount':row['user_count'],'firstRelease':row.get('first_release'),'lastRelease':row.get('last_release'),'assignedTo':{'id':str(row['assigned_to_user_id']),'type':'user'} if row['assigned_to_user_id'] else None,'project':{'id':str(row['project_id']),'slug':row['project_slug'],'name':row['project_name']},'stats':{'24h':stats or []}}

async def list_issues(db,user,org,query,project,environment,period,sort,limit,cursor):
    o=await org_access(db,user,org)
    p=table('projects',*[column(n) for n in ('id','slug','name','organization_id')]); cols=I.c
    sort_col={'date':cols.last_seen,'new':cols.first_seen,'freq':cols.times_seen,'user':cols.user_count}.get(sort,cols.last_seen)
    query_terms=list(parse(query)); from errata.domains.issues.search import Term
    # Несколько environment объединяются через OR, а не AND.
    from sqlalchemy import or_, cast, String, literal_column
    q=select(literal_column('issues.*'),p.c.slug.label('project_slug'),p.c.name.label('project_name')).select_from(I.join(p,cols.project_id==p.c.id)).where(p.c.organization_id==o['id'],compile_terms(tuple(query_terms),user['id']))
    if project and '-1' not in project: q=q.where(or_(cast(p.c.id,String).in_(project),p.c.slug.in_(project)))
    if environment: q=q.where(or_(*(compile_terms((Term('environment',v),),user['id']) for v in environment)))
    if period:
        try:
            n=int(period[:-1]); unit=period[-1]; seconds=n*{'h':3600,'d':86400,'m':60,'w':604800}[unit]
            if not 0<seconds<=366*86400: raise ValueError()
        except (ValueError,KeyError): raise DomainError(400,'invalid_period','Invalid statsPeriod') from None
        q=q.where(cols.last_seen>=datetime.now(UTC)-timedelta(seconds=seconds))
    reverse=False
    if cursor:
        value,identifier,reverse=decode(cursor,datetime if sort_col.name in ('first_seen','last_seen') else int)
        pair=tuple_(sort_col,cols.id); marker=tuple_(value,identifier)
        q=q.where(pair>marker if reverse else pair<marker)
    q=q.order_by(sort_col.asc() if reverse else sort_col.desc(),cols.id.asc() if reverse else cols.id.desc()).limit(limit+1)
    result=[dict(r) for r in (await db.execute(q)).mappings()]; extra=len(result)>limit; result=result[:limit]
    if reverse: result.reverse()
    stats=defaultdict(list)
    if result:
        for r in await rows(db,"SELECT issue_id,bucket,count FROM issue_stat_buckets WHERE issue_id=ANY(:ids) AND bucket>=now()-interval '24 hours' ORDER BY bucket",ids=[r['id'] for r in result]): stats[r['issue_id']].append([int(r['bucket'].timestamp()),r['count']])
    prev=encode(result[0][sort_col.name],result[0]['id'],True) if result else None
    nxt=encode(result[-1][sort_col.name],result[-1]['id']) if result else None
    return [issue_out(r,stats[r['id']]) for r in result],prev,nxt,extra if reverse else bool(cursor),bool(cursor) if reverse else extra

async def update_issue(db,user,issue_id,body,org=None):
    issue=await issue_access(db,user,issue_id,org)
    if body.assignedTo is not None and body.assignedTo!='':
        try: uid=int(body.assignedTo.removeprefix('user:'))
        except ValueError: raise DomainError(400,'invalid_assignee','Invalid assignee') from None
        if not await one(db,'SELECT 1 FROM memberships WHERE organization_id=:o AND user_id=:u',o=issue['organization_id'],u=uid): raise not_found()
    else: uid=None
    await execute(db,'UPDATE issues SET status=COALESCE(:s,status),assigned_to_user_id=CASE WHEN :a THEN :u ELSE assigned_to_user_id END WHERE id=:i',s=body.status,a='assignedTo' in body.model_fields_set,u=uid,i=issue_id)
    return issue_out(await issue_access(db,user,issue_id,org))
