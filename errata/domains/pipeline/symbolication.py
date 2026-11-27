"""Символикация JS вне транзакции pipeline."""
import asyncio
import logging
import orjson
from cachetools import LRUCache
from prometheus_client import Counter
from errata.core.db import rows
from errata.domains.releases.sourcemap import SourceMap
from errata.domains.releases.service import normalize_path
log=logging.getLogger(__name__)
ERRORS=Counter('errata_symbolication_errors_total','Failed symbolication')
class Symbolicator:
    def __init__(self,c): self.c=c; self.cache=LRUCache(maxsize=c.settings.SOURCEMAP_CACHE_BYTES,getsizeof=lambda m:m.size)
    async def symbolicate(self,entry):
        if b'javascript' not in entry.payload and b'node' not in entry.payload: return entry.payload
        try:
            data=orjson.loads(entry.payload)
            if data.get('platform') not in ('javascript','node'): return entry.payload
            frames=[f for e in (data.get('exception') or {}).get('values',[]) for f in (e.get('stacktrace') or {}).get('frames',[])]
            if not frames: return entry.payload
            release=data.get('release'); images=(data.get('debug_meta') or {}).get('images',[])
            debug={normalize_path(i.get('code_file') or ''):i.get('debug_id') for i in images if i.get('debug_id')}
            if not release and not debug: return entry.payload
            async with self.c.sessions() as db:
                files=await rows(db,'SELECT f.*,b.storage_key FROM release_files f JOIN file_blobs b ON b.organization_id=f.organization_id AND b.sha1=f.sha1 JOIN projects p ON p.organization_id=f.organization_id LEFT JOIN releases r ON r.id=f.release_id WHERE p.id=:p AND (f.debug_id=ANY(:d) OR r.version=:v) AND (f.dist=\'\' OR f.dist=:dist)',p=entry.project_id,d=list(debug.values()),v=release,dist=data.get('dist') or '')
            changed=False
            for f in frames:
                path=normalize_path(f.get('abs_path') or f.get('filename') or ''); did=debug.get(path)
                candidates=[r for r in files if (r['name'].endswith('.map') or r['headers'].get('content-type')=='application/json') and ((did and r['debug_id']==did) or normalize_path(r['name'])==path+'.map')]
                if not candidates or not f.get('lineno'): continue
                row=next((r for r in candidates if did and r['debug_id']==did),candidates[0]); sm=self.cache.get(row['sha1'])
                if sm is None:
                    sm=await asyncio.to_thread(SourceMap,await self.c.storage.get(row['storage_key']))
                    if sm.size<=self.cache.maxsize: self.cache[row['sha1']]=sm
                mapped=sm.lookup(int(f['lineno']),int(f.get('colno') or 1))
                if mapped:
                    f['data']=(f.get('data') or {})|{'original':{k:f.get(k) for k in ('filename','lineno','colno','function')}}; f.update(mapped); changed=True
            return orjson.dumps(data) if changed else entry.payload
        except Exception:
            ERRORS.inc(); log.exception('symbolication_failed'); return entry.payload
