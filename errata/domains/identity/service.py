"""Пароли, сессии и токены: храним только хэши."""
import asyncio
import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from errata.core.db import one, execute, rows
from errata.api.errors import DomainError, forbidden

def digest(token: str) -> str: return hashlib.sha256(token.encode()).hexdigest()
async def create_user(c,email,password,superuser=False):
    password_hash=await asyncio.to_thread(PasswordHasher().hash,password)
    async with c.sessions.begin() as db:
        return await one(db,'INSERT INTO users(email,password_hash,is_superuser) VALUES(:e,:p,:s) RETURNING id,email,is_superuser',e=email.strip().lower(),p=password_hash,s=superuser)
async def issue_token(c,uid,name,scopes,expires=None):
    token=secrets.token_urlsafe(32)
    async with c.sessions.begin() as db:
        row=await one(db,'INSERT INTO api_tokens(user_id,name,token_hash,scopes,expires_at) VALUES(:u,:n,:h,:s,:e) RETURNING id,name,scopes',u=uid,n=name,h=digest(token),s=scopes,e=expires)
    return row|{'token':token}
async def login(c,email,password,ip):
    key='login:'+digest(ip)
    attempts=await c.redis.eval("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",1,key)
    if attempts>15: raise DomainError(429,'rate_limited','Too many login attempts')
    async with c.sessions() as db: user=await one(db,'SELECT * FROM users WHERE email=:e AND is_active',e=email.strip().lower())
    valid=False
    if user:
        try: valid=await asyncio.to_thread(PasswordHasher().verify,user['password_hash'],password)
        except (VerificationError,InvalidHashError): valid=False
    if not valid: raise DomainError(401,'invalid_credentials','Invalid credentials')
    return await issue_token(c,user['id'],'session',['*'],datetime.now(UTC)+timedelta(seconds=c.settings.SESSION_TTL_SECONDS))
async def authenticate(c,token):
    async with c.sessions.begin() as db:
        user=await one(db,'SELECT u.id,u.email,u.is_superuser,t.id AS token_id,t.scopes FROM api_tokens t JOIN users u ON u.id=t.user_id WHERE t.token_hash=:h AND u.is_active AND (t.expires_at IS NULL OR t.expires_at>now())',h=digest(token))
        if not user: raise DomainError(401,'unauthorized','Invalid token')
        await execute(db,'UPDATE api_tokens SET last_used_at=now() WHERE id=:i AND (last_used_at IS NULL OR last_used_at<now()-interval \'1 minute\')',i=user['token_id'])
        return user

def require_scope(user, *scopes):
    if '*' not in user['scopes'] and not set(scopes).intersection(user['scopes']): raise forbidden()
async def org_access(db,user,org,write=False,owner=False):
    row=await one(db,'SELECT o.*,m.role FROM organizations o LEFT JOIN memberships m ON m.organization_id=o.id AND m.user_id=:u WHERE o.slug=:o OR CAST(o.id AS text)=:o',u=user['id'],o=str(org))
    if not row or (not user['is_superuser'] and not row['role']): raise forbidden()
    if not user['is_superuser'] and ((owner and row['role']!='owner') or (write and row['role'] not in ('owner','manager'))): raise forbidden()
    return row
