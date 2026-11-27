"""Доступ к сохранённым payload и кратким событиям."""
import asyncio
from uuid import UUID
from typing import Annotated
import orjson,zstandard
from fastapi import APIRouter,Request,Query
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import not_found
from errata.core.db import rows,one
from errata.domains.identity.service import require_scope
from errata.domains.issues.service import issue_access
from errata.domains.projects.service import project_access
router=APIRouter(tags=['events'])
def event_out(row):
    return {'id':row['event_id'].hex,'eventID':row['event_id'].hex,'groupID':str(row['issue_id']),'projectID':str(row['project_id']),'dateCreated':row['timestamp'],'title':row['title'],'message':row['title'],'platform':row['platform'],'release':row['release'],'environment':row['environment']}
async def detail(row):
    if not row: raise not_found()
    data=await asyncio.to_thread(lambda:orjson.loads(zstandard.ZstdDecompressor().decompress(row['payload'])))
    return data|event_out(row)
@router.get('/issues/{issue_id}/events/')
@router.get('/organizations/{org}/issues/{issue_id}/events/')
async def issue_events(issue_id:int,request:Request,user:CurrentUser,org:str|None=None,limit:Annotated[int,Query(ge=1,le=100)]=50)->list[dict]:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        await issue_access(db,user,issue_id,org); return [event_out(r) for r in await rows(db,'SELECT event_id,issue_id,project_id,timestamp,title,platform,release,environment FROM events WHERE issue_id=:i ORDER BY received_at DESC,event_id DESC LIMIT :n',i=issue_id,n=limit)]
@router.get('/issues/{issue_id}/events/{event_id}/')
@router.get('/organizations/{org}/issues/{issue_id}/events/{event_id}/')
async def issue_event(issue_id:int,event_id:str,request:Request,user:CurrentUser,org:str|None=None)->dict:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        await issue_access(db,user,issue_id,org)
        if event_id=='latest': row=await one(db,'SELECT * FROM events WHERE issue_id=:i ORDER BY received_at DESC LIMIT 1',i=issue_id)
        elif event_id=='oldest': row=await one(db,'SELECT * FROM events WHERE issue_id=:i ORDER BY received_at ASC LIMIT 1',i=issue_id)
        else:
            try: eid=UUID(event_id)
            except ValueError: raise not_found() from None
            row=await one(db,'SELECT * FROM events WHERE issue_id=:i AND event_id=:e ORDER BY received_at DESC LIMIT 1',i=issue_id,e=eid)
    return await detail(row)
@router.get('/projects/{org}/{project}/events/{event_id}/')
async def project_event(org:str,project:str,event_id:UUID,request:Request,user:CurrentUser)->dict:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        p=await project_access(db,user,org,project); row=await one(db,'SELECT * FROM events WHERE project_id=:p AND event_id=:e ORDER BY received_at DESC LIMIT 1',p=p['id'],e=event_id)
    return await detail(row)
