"""Управление alert rules и тестовые доставки."""
from typing import Literal,Annotated
import orjson
from fastapi import APIRouter,Request
from pydantic import BaseModel,Field,ConfigDict,HttpUrl
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import not_found,DomainError
from errata.core.db import rows,one,execute
from errata.domains.identity.service import require_scope
from errata.domains.projects.service import project_access
from errata.domains.alerts.channels import channel
router=APIRouter(tags=['alerts'])
class Action(BaseModel):
    model_config=ConfigDict(extra='forbid',populate_by_name=True)
    type:Literal['email','webhook','slack','telegram']
    url:HttpUrl|None=None
    secret:str|None=None
    token:str|None=None
    chat_id:str|None=None
    to:str|None=None
    sender:str|None=Field(default=None,alias='from')
class Rule(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=1,max_length=100)
    kind:Literal['new_issue','regression','event_frequency']
    filters:dict=Field(default_factory=dict)
    actions:list[Action]=Field(min_length=1,max_length=10)
    cooldown:int=Field(default=1800,ge=1,le=86400)
    threshold:int=Field(default=10,ge=1)
    window_minutes:int=Field(default=5,ge=1,le=120)
    is_active:bool=True

def params(body): return dict(n=body.name,k=body.kind,f=orjson.dumps(body.filters).decode(),a=orjson.dumps([a.model_dump(mode='json',exclude_none=True,by_alias=True) for a in body.actions]).decode(),c=body.cooldown,t=body.threshold,w=body.window_minutes,b=body.is_active)
def redact(row):
    if row: row['actions']=[{k:v for k,v in a.items() if k not in ('secret','token','url')} for a in row['actions']]
    return row
@router.get('/projects/{org}/{project}/rules/')
async def rules(org:str,project:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'project:read','project:write','project:admin')
    async with container(request).sessions() as db:
        p=await project_access(db,user,org,project); return [redact(r) for r in await rows(db,'SELECT * FROM alert_rules WHERE project_id=:p ORDER BY id',p=p['id'])]
@router.post('/projects/{org}/{project}/rules/',status_code=201)
async def create_rule(org:str,project:str,body:Rule,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin')
    async with container(request).sessions.begin() as db:
        p=await project_access(db,user,org,project,True)
        return redact(await one(db,'INSERT INTO alert_rules(project_id,name,kind,filters,actions,cooldown,threshold,window_minutes,is_active) VALUES(:p,:n,:k,CAST(:f AS jsonb),CAST(:a AS jsonb),:c,:t,:w,:b) RETURNING *',p=p['id'],**params(body)))
@router.get('/projects/{org}/{project}/rules/{rule_id}/')
async def get_rule(org:str,project:str,rule_id:int,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:read','project:write','project:admin')
    async with container(request).sessions() as db:
        p=await project_access(db,user,org,project); row=await one(db,'SELECT * FROM alert_rules WHERE id=:i AND project_id=:p',i=rule_id,p=p['id'])
        if not row: raise not_found()
        return redact(row)
@router.put('/projects/{org}/{project}/rules/{rule_id}/')
async def update_rule(org:str,project:str,rule_id:int,body:Rule,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin')
    async with container(request).sessions.begin() as db:
        p=await project_access(db,user,org,project,True)
        row=await one(db,'UPDATE alert_rules SET name=:n,kind=:k,filters=CAST(:f AS jsonb),actions=CAST(:a AS jsonb),cooldown=:c,threshold=:t,window_minutes=:w,is_active=:b WHERE id=:i AND project_id=:p RETURNING *',i=rule_id,p=p['id'],**params(body))
        if not row: raise not_found()
        return redact(row)
@router.delete('/projects/{org}/{project}/rules/{rule_id}/',status_code=204)
async def delete_rule(org:str,project:str,rule_id:int,request:Request,user:CurrentUser)->None:
    require_scope(user,'project:admin')
    async with container(request).sessions.begin() as db:
        p=await project_access(db,user,org,project,True); await execute(db,'DELETE FROM alert_rules WHERE id=:i AND project_id=:p',i=rule_id,p=p['id'])
@router.post('/projects/{org}/{project}/rules/{rule_id}/test/')
async def test_rule(org:str,project:str,rule_id:int,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin'); c=container(request)
    async with c.sessions() as db:
        p=await project_access(db,user,org,project,True); row=await one(db,'SELECT * FROM alert_rules WHERE id=:i AND project_id=:p',i=rule_id,p=p['id'])
        if not row: raise not_found()
    for action in row['actions']:
        try: await channel(c.settings,action).send({'kind':'test','project_id':p['id'],'title':row['name']})
        except Exception as exc: raise DomainError(502,'delivery_failed',type(exc).__name__) from exc
    return {'sent':True}
