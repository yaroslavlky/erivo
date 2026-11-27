"""HTTP идентичности."""
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import forbidden
from errata.core.db import execute,rows
from errata.domains.identity.service import login,create_user,issue_token,require_scope
router=APIRouter(tags=['identity'])
class Credentials(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email: str=Field(min_length=3,max_length=254)
    password: str=Field(min_length=8,max_length=1024)
class TokenInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=1,max_length=100)
    scopes:list[str]=Field(default_factory=lambda:['org:read','project:read','event:read'])
@router.post('/auth/login/')
async def login_route(body:Credentials,request:Request)->dict:
    return await login(container(request),body.email,body.password,request.client.host if request.client else '')
@router.post('/auth/register/',status_code=201)
async def register(body:Credentials,request:Request)->dict:
    c=container(request)
    if not c.settings.ENABLE_USER_REGISTRATION: raise forbidden()
    return await create_user(c,body.email,body.password)
@router.get('/auth/me/')
async def me(user:CurrentUser)->dict: return {k:v for k,v in user.items() if k!='token_id'}
@router.post('/auth/logout/',status_code=204)
async def logout(request:Request,user:CurrentUser)->None:
    async with container(request).sessions.begin() as db: await execute(db,'DELETE FROM api_tokens WHERE id=:i',i=user['token_id'])
@router.get('/auth/tokens/')
async def list_tokens(request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'*')
    async with container(request).sessions() as db: return await rows(db,'SELECT id,name,scopes,last_used_at,expires_at FROM api_tokens WHERE user_id=:u',u=user['id'])
@router.post('/auth/tokens/',status_code=201)
async def new_token(body:TokenInput,request:Request,user:CurrentUser)->dict:
    require_scope(user,'*'); return await issue_token(container(request),user['id'],body.name,body.scopes)
@router.delete('/auth/tokens/{token_id}/',status_code=204)
async def revoke(token_id:int,request:Request,user:CurrentUser)->None:
    require_scope(user,'*')
    async with container(request).sessions.begin() as db: await execute(db,'DELETE FROM api_tokens WHERE id=:i AND user_id=:u',i=token_id,u=user['id'])
