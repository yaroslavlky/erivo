"""Проекты, ключи и DSN."""
from uuid import uuid4
import orjson
from fastapi import APIRouter,Request
from pydantic import BaseModel,ConfigDict,Field
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import not_found
from errata.core.db import one,rows,execute
from errata.domains.identity.service import org_access,require_scope
from errata.domains.projects.service import project_access,dsn
router=APIRouter(tags=['projects'])
class ProjectInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=1,max_length=100)
    slug:str=Field(pattern=r'^[a-z0-9][a-z0-9-]{0,62}$')
    platform:str|None=None
class ProjectUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str|None=None
    platform:str|None=None
    settings:dict|None=None
    is_active:bool|None=None
    retention_days:int|None=Field(default=None,ge=1,le=3650)
class KeyInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    label:str='Default'
    is_active:bool=True
    rate_limit_count:int=Field(default=0,ge=0)
    rate_limit_window:int=Field(default=60,ge=1)
async def invalidate(c,pid):
    c.keys.invalidate(pid); await c.redis.publish('project:invalidate',str(pid))
def key_out(c,row): return {'id':str(row['id']),'public':row['public_key'],'name':row['label'],'isActive':row['is_active'],'dsn':{'public':dsn(c.settings.PUBLIC_URL,row['project_id'],row['public_key'])},'rateLimit':{'count':row['rate_limit_count'],'window':row['rate_limit_window']}}
@router.get('/organizations/{org}/projects/')
async def list_projects(org:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'project:read','project:write','project:admin','project:releases','org:ci')
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); return await rows(db,'SELECT * FROM projects WHERE organization_id=:o ORDER BY id',o=o['id'])
@router.post('/organizations/{org}/projects/',status_code=201)
async def create_project(org:str,body:ProjectInput,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        o=await org_access(db,user,org,write=True)
        p=await one(db,'INSERT INTO projects(organization_id,name,slug,platform) VALUES(:o,:n,:s,:p) RETURNING *',o=o['id'],n=body.name,s=body.slug,p=body.platform)
        key=await one(db,'INSERT INTO project_keys(project_id,public_key) VALUES(:p,:k) RETURNING *',p=p['id'],k=uuid4().hex)
    return p|{'keys':[key_out(c,key)]}
@router.get('/projects/{org}/{project}/')
async def get_project(org:str,project:str,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:read','project:write','project:admin','project:releases','org:ci')
    async with container(request).sessions() as db: return await project_access(db,user,org,project)
@router.put('/projects/{org}/{project}/')
async def update_project(org:str,project:str,body:ProjectUpdate,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        p=await project_access(db,user,org,project,True)
        result=await one(db,'UPDATE projects SET name=COALESCE(:n,name),platform=COALESCE(:p,platform),settings=COALESCE(CAST(:s AS jsonb),settings),is_active=COALESCE(:a,is_active),retention_days=COALESCE(:r,retention_days) WHERE id=:i RETURNING *',n=body.name,p=body.platform,s=orjson.dumps(body.settings).decode() if body.settings is not None else None,a=body.is_active,r=body.retention_days,i=p['id'])
    await invalidate(c,p['id']); return result
@router.delete('/projects/{org}/{project}/',status_code=204)
async def delete_project(org:str,project:str,request:Request,user:CurrentUser)->None:
    require_scope(user,'project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        p=await project_access(db,user,org,project,True); await execute(db,'DELETE FROM projects WHERE id=:i',i=p['id'])
    await invalidate(c,p['id'])
@router.get('/projects/{org}/{project}/keys/')
async def keys(org:str,project:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'project:read','project:write','project:admin'); c=container(request)
    async with c.sessions() as db:
        p=await project_access(db,user,org,project); return [key_out(c,r) for r in await rows(db,'SELECT * FROM project_keys WHERE project_id=:p',p=p['id'])]
@router.post('/projects/{org}/{project}/keys/',status_code=201)
async def create_key(org:str,project:str,body:KeyInput,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        p=await project_access(db,user,org,project,True); row=await one(db,'INSERT INTO project_keys(project_id,public_key,label,is_active,rate_limit_count,rate_limit_window) VALUES(:p,:k,:l,:a,:n,:w) RETURNING *',p=p['id'],k=uuid4().hex,l=body.label,a=body.is_active,n=body.rate_limit_count,w=body.rate_limit_window)
    await invalidate(c,p['id']); return key_out(c,row)
@router.put('/projects/{org}/{project}/keys/{key_id}/')
async def update_key(org:str,project:str,key_id:int,body:KeyInput,request:Request,user:CurrentUser)->dict:
    require_scope(user,'project:write','project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        p=await project_access(db,user,org,project,True); row=await one(db,'UPDATE project_keys SET label=:l,is_active=:a,rate_limit_count=:n,rate_limit_window=:w WHERE id=:i AND project_id=:p RETURNING *',l=body.label,a=body.is_active,n=body.rate_limit_count,w=body.rate_limit_window,i=key_id,p=p['id'])
        if not row: raise not_found()
    await invalidate(c,p['id']); return key_out(c,row)
@router.delete('/projects/{org}/{project}/keys/{key_id}/',status_code=204)
async def delete_key(org:str,project:str,key_id:int,request:Request,user:CurrentUser)->None:
    require_scope(user,'project:admin'); c=container(request)
    async with c.sessions.begin() as db:
        p=await project_access(db,user,org,project,True); await execute(db,'DELETE FROM project_keys WHERE project_id=:p AND id=:i',p=p['id'],i=key_id)
    await invalidate(c,p['id'])
