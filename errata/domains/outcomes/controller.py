"""Статистика проекта и организации."""
from fastapi import APIRouter,Request
from errata.api.dependencies import CurrentUser,container
from errata.domains.identity.service import org_access,require_scope
from errata.domains.projects.service import project_access
from errata.core.db import rows
router=APIRouter(tags=['statistics'])
@router.get('/organizations/{org}/stats/')
@router.get('/organizations/{org}/stats_v2/')
async def org_stats(org:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'org:read','event:read','event:admin')
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); return await rows(db,'SELECT bucket,category,outcome,reason,sum(count) AS count FROM outcomes JOIN projects ON projects.id=outcomes.project_id WHERE organization_id=:o GROUP BY bucket,category,outcome,reason ORDER BY bucket',o=o['id'])
@router.get('/projects/{org}/{project}/stats/')
async def project_stats(org:str,project:str,request:Request,user:CurrentUser)->list[dict]:
    require_scope(user,'project:read','event:read','event:admin')
    async with container(request).sessions() as db:
        p=await project_access(db,user,org,project); return await rows(db,'SELECT bucket,category,outcome,reason,count FROM outcomes WHERE project_id=:p ORDER BY bucket',p=p['id'])
