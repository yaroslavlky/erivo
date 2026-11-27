"""Доступ к проектам и загрузчик key-cache."""
from urllib.parse import urlsplit,urlunsplit
from errata.core.db import one
from errata.domains.identity.service import org_access
from errata.domains.ingest.auth import ProjectKey
from errata.api.errors import not_found

async def load_key(sessions,pid,key):
    async with sessions() as db:
        row=await one(db,'SELECT p.id,p.settings,p.is_active AND k.is_active AS active,k.rate_limit_count,k.rate_limit_window FROM project_keys k JOIN projects p ON p.id=k.project_id WHERE p.id=:p AND k.public_key=:k',p=pid,k=key)
    return ProjectKey(row['id'],row['active'],row['rate_limit_count'],row['rate_limit_window'],row['settings']) if row else None
async def project_access(db,user,org,project,write=False):
    o=await org_access(db,user,org,write=write)
    p=await one(db,'SELECT * FROM projects WHERE organization_id=:o AND (slug=:p OR CAST(id AS text)=:p)',o=o['id'],p=str(project))
    if not p: raise not_found()
    return p

def dsn(public_url:str,pid:int,key:str)->str:
    parts=urlsplit(public_url)
    return urlunsplit((parts.scheme,key+'@'+parts.netloc,parts.path.rstrip('/')+'/'+str(pid),'',''))
