"""Issues, поиск, массовые операции, теги и статистика."""
from typing import Annotated,Literal
from fastapi import APIRouter,Request,Response,Query
from pydantic import BaseModel,ConfigDict
from errata.api.dependencies import CurrentUser,container
from errata.api.pagination import links
from errata.api.errors import DomainError
from errata.core.db import execute,rows
from errata.domains.identity.service import require_scope
from errata.domains.issues.service import list_issues,issue_access,issue_out,update_issue
router=APIRouter(tags=['issues'])
class IssueUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid')
    status:Literal['unresolved','resolved','ignored']|None=None
    assignedTo:str|None=None
@router.get('/organizations/{org}/issues/')
async def issues(org:str,request:Request,response:Response,user:CurrentUser,query:Annotated[str,Query(max_length=4000)]='is:unresolved',project:Annotated[list[str]|None,Query()]=None,environment:Annotated[list[str]|None,Query()]=None,statsPeriod:str|None=None,sort:Literal['date','new','freq','user']='date',limit:Annotated[int,Query(ge=1,le=100)]=50,cursor:str|None=None)->list[dict]:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        result,prev,nxt,has_prev,has_next=await list_issues(db,user,org,query,project,environment,statsPeriod,sort,limit,cursor)
    links(request,response,prev,nxt,has_prev,has_next); return result
@router.get('/issues/{issue_id}/')
@router.get('/organizations/{org}/issues/{issue_id}/')
async def issue_detail(issue_id:int,request:Request,user:CurrentUser,org:str|None=None)->dict:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db: return issue_out(await issue_access(db,user,issue_id,org))
@router.put('/issues/{issue_id}/')
@router.put('/organizations/{org}/issues/{issue_id}/')
async def edit_issue(issue_id:int,body:IssueUpdate,request:Request,user:CurrentUser,org:str|None=None)->dict:
    require_scope(user,'event:write','event:admin')
    async with container(request).sessions.begin() as db: return await update_issue(db,user,issue_id,body,org)
@router.put('/organizations/{org}/issues/')
async def bulk_edit(org:str,body:IssueUpdate,request:Request,user:CurrentUser,id:Annotated[list[int],Query(max_length=100)])->list[dict]:
    require_scope(user,'event:write','event:admin')
    async with container(request).sessions.begin() as db: return [await update_issue(db,user,i,body,org) for i in sorted(set(id))]
@router.delete('/issues/{issue_id}/',status_code=204)
@router.delete('/organizations/{org}/issues/{issue_id}/',status_code=204)
async def delete_issue(issue_id:int,request:Request,user:CurrentUser,org:str|None=None)->None:
    require_scope(user,'event:admin')
    async with container(request).sessions.begin() as db:
        await issue_access(db,user,issue_id,org); await execute(db,'DELETE FROM issues WHERE id=:i',i=issue_id)
@router.delete('/organizations/{org}/issues/',status_code=204)
async def bulk_delete(org:str,request:Request,user:CurrentUser,id:Annotated[list[int],Query(max_length=100)])->None:
    require_scope(user,'event:admin')
    async with container(request).sessions.begin() as db:
        for i in sorted(set(id)): await issue_access(db,user,i,org)
        await execute(db,'DELETE FROM issues WHERE id=ANY(:ids)',ids=id)
@router.get('/issues/{issue_id}/tags/')
@router.get('/organizations/{org}/issues/{issue_id}/tags/')
async def tags(issue_id:int,request:Request,user:CurrentUser,org:str|None=None)->list[dict]:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        await issue_access(db,user,issue_id,org)
        return await rows(db,'SELECT key,count(*) AS "uniqueValues",sum(count) AS "totalValues" FROM issue_tag_values WHERE issue_id=:i GROUP BY key ORDER BY key',i=issue_id)
@router.get('/issues/{issue_id}/tags/{key}/values/')
async def tag_values(issue_id:int,key:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        await issue_access(db,user,issue_id); return await rows(db,'SELECT value,count AS "timesSeen",first_seen AS "firstSeen",last_seen AS "lastSeen" FROM issue_tag_values WHERE issue_id=:i AND key=:k ORDER BY count DESC,value',i=issue_id,k=key)
@router.get('/issues/{issue_id}/stats/')
async def issue_stats(issue_id:int,request:Request,user:CurrentUser)->list[list[int]]:
    require_scope(user,'event:read','event:write','event:admin')
    async with container(request).sessions() as db:
        await issue_access(db,user,issue_id); return [[int(r['bucket'].timestamp()),r['count']] for r in await rows(db,'SELECT bucket,count FROM issue_stat_buckets WHERE issue_id=:i ORDER BY bucket',i=issue_id)]
