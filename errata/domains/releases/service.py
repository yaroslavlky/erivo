"""Контент-адресное хранение и безопасная индексация artifact bundle."""
import asyncio
import hashlib
import io
import zipfile
import re
from urllib.parse import urlsplit
import orjson
from errata.core.db import execute,one,rows
from errata.api.errors import DomainError
SHA=re.compile(r'^[0-9a-f]{40}$')
def checksum(data:bytes)->str: return hashlib.sha1(data,usedforsecurity=False).hexdigest()
def validate_checksum(value:str):
    if not SHA.fullmatch(value): raise DomainError(400,'invalid_checksum','Expected SHA-1 hex')
def normalize_path(name:str)->str:
    if name.startswith('~/'): return name[1:]
    p=urlsplit(name)
    return p.path if p.scheme else name.split('?')[0]
async def store_blob(c,org,data,expected=None):
    sha=checksum(data)
    if expected and sha!=expected: raise DomainError(400,'checksum_mismatch','Chunk checksum mismatch')
    key=f'blobs/{org}/{sha}'; await c.storage.put(key,data)
    async with c.sessions.begin() as db: await execute(db,'INSERT INTO file_blobs VALUES(:o,:s,:n,:k) ON CONFLICT DO NOTHING',o=org,s=sha,n=len(data),k=key)
    return sha
async def index_file(db,org,release,debug,name,dist,sha,headers):
    return await one(db,'INSERT INTO release_files(organization_id,release_id,debug_id,name,dist,sha1,headers) VALUES(:o,:r,:d,:n,:di,:s,CAST(:h AS jsonb)) ON CONFLICT(organization_id,release_id,debug_id,name,dist) DO UPDATE SET sha1=excluded.sha1,headers=excluded.headers RETURNING id,name,sha1',o=org,r=release,d=debug,n=name,di=dist or '',s=sha,h=orjson.dumps(headers).decode())

def unpack_bundle(data:bytes):
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        infos=archive.infolist()
        if len(infos)>10000 or sum(i.file_size for i in infos)>128*1024*1024: raise ValueError('bundle too large')
        manifest=orjson.loads(archive.read('manifest.json'))
        files=[]
        for path,meta in manifest['files'].items():
            if path not in archive.namelist(): raise ValueError('manifest file missing')
            content=archive.read(path); headers={str(k).lower():v for k,v in (meta.get('headers') or {}).items()}
            name=meta.get('url') or path; debug=headers.get('debug-id') or meta.get('debug_id')
            if not debug and (name.endswith('.map') or meta.get('type')=='source_map'):
                try:
                    source=orjson.loads(content); debug=source.get('debug_id') or source.get('debugId')
                except orjson.JSONDecodeError: pass
            files.append((name,debug,headers,content))
        return files

async def assemble(c,org,body):
    validate_checksum(body.checksum)
    for sha in body.chunks: validate_checksum(sha)
    async with c.sessions() as db:
        existing=await one(db,'SELECT state FROM artifact_bundles WHERE organization_id=:o AND checksum=:s',o=org,s=body.checksum)
        if existing: return {'state':existing['state'],'missingChunks':[]}
        chunks=await rows(db,'SELECT sha1,storage_key,size FROM file_blobs WHERE organization_id=:o AND sha1=ANY(:s)',o=org,s=body.chunks)
    by_sha={r['sha1']:r for r in chunks}; missing=[s for s in body.chunks if s not in by_sha]
    if missing or not body.chunks: return {'state':'not_found','missingChunks':missing}
    if sum(by_sha[s]['size'] for s in body.chunks)>128*1024*1024: raise DomainError(413,'bundle_too_large','Bundle too large')
    raw=b''.join([await c.storage.get(by_sha[s]['storage_key']) for s in body.chunks])
    if checksum(raw)!=body.checksum: raise DomainError(400,'checksum_mismatch','Bundle checksum mismatch')
    try: files=await asyncio.to_thread(unpack_bundle,raw)
    except (ValueError,KeyError,zipfile.BadZipFile) as exc: raise DomainError(400,'invalid_bundle','Invalid artifact bundle') from exc
    indexed=[]
    for name,debug,headers,data in files: indexed.append((name,debug,headers,await store_blob(c,org,data)))
    async with c.sessions.begin() as db:
        release=None
        if body.version:
            await execute(db,'INSERT INTO releases(organization_id,version) VALUES(:o,:v) ON CONFLICT DO NOTHING',o=org,v=body.version)
            release=(await one(db,'SELECT id FROM releases WHERE organization_id=:o AND version=:v',o=org,v=body.version))['id']
            await execute(db,'INSERT INTO release_projects SELECT :r,id FROM projects WHERE organization_id=:o AND slug=ANY(:p) ON CONFLICT DO NOTHING',r=release,o=org,p=body.projects)
        for name,debug,headers,sha in indexed: await index_file(db,org,release,debug,name,body.dist,sha,headers)
        await execute(db,"INSERT INTO artifact_bundles VALUES(:o,:s,'ok') ON CONFLICT DO NOTHING",o=org,s=body.checksum)
    return {'state':'ok','missingChunks':[]}
