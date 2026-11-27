"""Организации, membership и приглашения."""
import secrets
from datetime import datetime, UTC, timedelta
import orjson
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import forbidden,not_found
from errata.core.db import one,rows,execute
from errata.domains.identity.service import org_access,require_scope,digest
router=APIRouter(tags=['organizations'])
class OrgInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=1,max_length=100)
    slug:str=Field(pattern=r'^[a-z0-9][a-z0-9-]{0,62}$')
class OrgUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str|None=None
    settings:dict|None=None
class Invite(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email:str=Field(min_length=3,max_length=254)
    role:Literal['manager','member']='member'
class Accept(BaseModel): token:str
class MemberUpdate(BaseModel): role:Literal['manager','member']
@router.get('/organizations/')
async def list_orgs(request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'org:read','org:write','org:admin','org:ci')
    async with container(request).sessions() as db: return await rows(db,'SELECT o.id,o.name,o.slug FROM organizations o LEFT JOIN memberships m ON m.organization_id=o.id AND m.user_id=:u WHERE :super OR m.user_id IS NOT NULL ORDER BY o.id',u=user['id'],super=user['is_superuser'])
@router.post('/organizations/',status_code=201)
async def create_org(body:OrgInput,request:Request,user:CurrentUser)->dict:
    require_scope(user,'*')
    async with container(request).sessions.begin() as db:
        org=await one(db,'INSERT INTO organizations(name,slug) VALUES(:n,:s) RETURNING *',n=body.name,s=body.slug)
        await execute(db,"INSERT INTO memberships VALUES(:o,:u,'owner')",o=org['id'],u=user['id']); return org
@router.get('/organizations/{org}/')
async def get_org(org:str,request:Request,user:CurrentUser)->dict:
    require_scope(user,'org:read','org:write','org:admin','org:ci')
    async with container(request).sessions() as db: return await org_access(db,user,org)
@router.put('/organizations/{org}/')
async def update_org(org:str,body:OrgUpdate,request:Request,user:CurrentUser)->dict:
    require_scope(user,'org:write','org:admin')
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,write=True)
        return await one(db,'UPDATE organizations SET name=COALESCE(:n,name),settings=COALESCE(CAST(:s AS jsonb),settings) WHERE id=:i RETURNING *',n=body.name,s=orjson.dumps(body.settings).decode() if body.settings is not None else None,i=o['id'])
@router.get('/organizations/{org}/members/')
async def members(org:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'org:read','org:write','org:admin')
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); return await rows(db,'SELECT u.id,u.email,m.role FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organization_id=:o',o=o['id'])
@router.post('/organizations/{org}/members/',status_code=201)
async def invite(org:str,body:Invite,request:Request,user:CurrentUser)->dict:
    require_scope(user,'org:write','org:admin'); token=secrets.token_urlsafe(32)
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,owner=True)
        row=await one(db,'INSERT INTO invitations(organization_id,email,role,token_hash,expires_at) VALUES(:o,:e,:r,:t,:x) ON CONFLICT(organization_id,email) DO UPDATE SET role=excluded.role,token_hash=excluded.token_hash,expires_at=excluded.expires_at RETURNING id,email,role',o=o['id'],e=body.email.lower(),r=body.role,t=digest(token),x=datetime.now(UTC)+timedelta(days=7))
        return row|{'token':token}
@router.post('/invitations/accept/')
async def accept(body:Accept,request:Request,user:CurrentUser)->dict:
    require_scope(user,'*')
    async with container(request).sessions.begin() as db:
        invite=await one(db,'DELETE FROM invitations WHERE token_hash=:t AND email=:e AND expires_at>now() RETURNING *',t=digest(body.token),e=user['email'])
        if not invite: raise not_found()
        await execute(db,'INSERT INTO memberships VALUES(:o,:u,:r) ON CONFLICT DO NOTHING',o=invite['organization_id'],u=user['id'],r=invite['role']); return {'accepted':True}
@router.put('/organizations/{org}/members/{uid}/')
async def update_member(org:str,uid:int,body:MemberUpdate,request:Request,user:CurrentUser)->dict:
    require_scope(user,'org:admin')
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,owner=True)
        row=await one(db,"UPDATE memberships SET role=:r WHERE organization_id=:o AND user_id=:u AND role!='owner' RETURNING *",r=body.role,o=o['id'],u=uid)
        if not row: raise forbidden()
        return row
@router.delete('/organizations/{org}/members/{uid}/',status_code=204)
async def delete_member(org:str,uid:int,request:Request,user:CurrentUser)->None:
    require_scope(user,'org:admin')
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,owner=True); await execute(db,"DELETE FROM memberships WHERE organization_id=:o AND user_id=:u AND role!='owner'",o=o['id'],u=uid)
