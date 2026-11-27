"""Release API и chunk protocol для CLI."""
from datetime import datetime
from fastapi import APIRouter,Request,UploadFile,File,Form
from pydantic import BaseModel,Field,ConfigDict
from errata.api.dependencies import CurrentUser,container
from errata.api.errors import not_found,DomainError
from errata.core.db import rows,one,execute
from errata.domains.identity.service import org_access,require_scope
from errata.domains.releases.service import store_blob,index_file,assemble,validate_checksum
router=APIRouter(tags=['releases'])
class ReleaseInput(BaseModel):
    model_config=ConfigDict(extra='ignore')
    version:str=Field(min_length=1,max_length=200)
    projects:list[str]=Field(default_factory=list)
    ref:str|None=None
    dateReleased:datetime|None=None
class ReleaseUpdate(BaseModel):
    model_config=ConfigDict(extra='ignore')
    ref:str|None=None
    dateReleased:datetime|None=None
class AssembleInput(BaseModel):
    checksum:str
    chunks:list[str]=Field(max_length=1024)
    projects:list[str]=Field(default_factory=list)
    version:str|None=None
    dist:str|None=None

def scope(user,write=False):
    require_scope(user,*(['project:releases','project:write','project:admin','org:ci'] if write else ['project:read','project:releases','project:write','project:admin','org:ci']))
async def release_row(db,org,version):
    row=await one(db,'SELECT * FROM releases WHERE organization_id=:o AND version=:v',o=org,v=version)
    if not row: raise not_found()
    return row
async def out(db,row):
    projects=await rows(db,'SELECT p.id,p.slug,p.name FROM projects p JOIN release_projects rp ON rp.project_id=p.id WHERE rp.release_id=:i',i=row['id'])
    return {'version':row['version'],'ref':row['ref'],'dateCreated':row['date_created'],'dateReleased':row['date_released'],'projects':projects}
@router.get('/organizations/{org}/releases/')
async def releases(org:str,request:Request,user:CurrentUser)->list[dict]:
    scope(user)
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); return [await out(db,r) for r in await rows(db,'SELECT * FROM releases WHERE organization_id=:o ORDER BY date_created DESC LIMIT 100',o=o['id'])]
@router.post('/organizations/{org}/releases/',status_code=201)
async def new_release(org:str,body:ReleaseInput,request:Request,user:CurrentUser)->dict:
    scope(user,True)
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,write=True)
        await execute(db,'INSERT INTO releases(organization_id,version,ref,date_released) VALUES(:o,:v,:r,:d) ON CONFLICT DO NOTHING',o=o['id'],v=body.version,r=body.ref,d=body.dateReleased)
        r=await release_row(db,o['id'],body.version)
        await execute(db,'INSERT INTO release_projects SELECT :r,id FROM projects WHERE organization_id=:o AND slug=ANY(:p) ON CONFLICT DO NOTHING',r=r['id'],o=o['id'],p=body.projects)
        return await out(db,r)
@router.get('/organizations/{org}/releases/{version:path}/files/')
async def release_files(org:str,version:str,request:Request,user:CurrentUser)->list[dict]:
    scope(user)
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); r=await release_row(db,o['id'],version)
        return await rows(db,'SELECT id,name,sha1,headers,dist FROM release_files WHERE release_id=:r',r=r['id'])
@router.post('/organizations/{org}/releases/{version:path}/files/',status_code=201)
async def upload_file(org:str,version:str,request:Request,user:CurrentUser,file:UploadFile=File(),name:str|None=Form(None),dist:str|None=Form(None),header:list[str]=Form(default=[]))->dict:
    scope(user,True); c=container(request)
    async with c.sessions() as db:
        o=await org_access(db,user,org,write=True); r=await release_row(db,o['id'],version)
    data=await file.read(64*1024*1024+1)
    if len(data)>64*1024*1024: raise DomainError(413,'file_too_large','File too large')
    sha=await store_blob(c,o['id'],data); headers={k.lower():v.strip() for item in header for k,sep,v in [item.partition(':')] if sep}
    async with c.sessions.begin() as db: return await index_file(db,o['id'],r['id'],headers.get('debug-id'),name or file.filename or sha,dist,sha,headers)
@router.get('/organizations/{org}/releases/{version:path}/')
async def get_release(org:str,version:str,request:Request,user:CurrentUser)->dict:
    scope(user)
    async with container(request).sessions() as db:
        o=await org_access(db,user,org); return await out(db,await release_row(db,o['id'],version))
@router.put('/organizations/{org}/releases/{version:path}/')
async def finish_release(org:str,version:str,body:ReleaseUpdate,request:Request,user:CurrentUser)->dict:
    scope(user,True)
    async with container(request).sessions.begin() as db:
        o=await org_access(db,user,org,write=True); r=await release_row(db,o['id'],version)
        row=await one(db,'UPDATE releases SET ref=COALESCE(:r,ref),date_released=COALESCE(:d,date_released) WHERE id=:i RETURNING *',r=body.ref,d=body.dateReleased,i=r['id']); return await out(db,row)
@router.get('/organizations/{org}/chunk-upload/')
async def chunk_options(org:str,request:Request,user:CurrentUser)->dict:
    scope(user,True); c=container(request)
    async with c.sessions() as db: await org_access(db,user,org,write=True)
    return {'url':c.settings.PUBLIC_URL.rstrip('/')+f'/api/0/organizations/{org}/chunk-upload/','chunkSize':1048576,'chunksPerRequest':32,'maxFileSize':134217728,'maxRequestSize':33554432,'concurrency':4,'hashAlgorithm':'sha1','compression':[],'accept':['release_files','artifact_bundles','artifact_bundles_v2']}
@router.post('/organizations/{org}/chunk-upload/')
async def upload_chunks(org:str,request:Request,user:CurrentUser)->dict:
    scope(user,True); c=container(request)
    async with c.sessions() as db: o=await org_access(db,user,org,write=True)
    async with request.form(max_files=32,max_fields=32,max_part_size=1048576) as form:
        for name,file in form.multi_items():
            if not hasattr(file,'read'): continue
            sha=file.filename if name=='file' else name; validate_checksum(sha)
            data=await file.read(1048577)
            if len(data)>1048576: raise DomainError(413,'chunk_too_large','Chunk too large')
            await store_blob(c,o['id'],data,sha)
    return {}
@router.post('/organizations/{org}/artifactbundle/assemble/')
async def assemble_bundle(org:str,body:AssembleInput,request:Request,user:CurrentUser)->dict:
    scope(user,True); c=container(request)
    async with c.sessions() as db: o=await org_access(db,user,org,write=True)
    return await assemble(c,o['id'],body)
