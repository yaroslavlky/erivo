"""Сырые Starlette endpoints: авторизация, лимиты, enqueue."""
import fnmatch
import time
from uuid import uuid4
from redis.exceptions import RedisError
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from errata.domains.ingest.auth import public_key
from errata.domains.ingest.buffer import Entry, Full
from errata.domains.ingest.compression import read_body
from errata.domains.ingest.envelope import EnvelopeError, TooLarge, parse_envelope, normalize_id

ITEM_HANDLERS={'event':'error','attachment':'attachment','transaction':'transaction','session':'session','sessions':'session','check_in':'monitor','log':'log','profile':'profile','client_report':'internal','user_report':'feedback'}
CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'X-Sentry-Error, X-Sentry-Rate-Limits, Retry-After'}

def error(status: int, message: str, retry: int=0):
    headers=CORS|{'X-Sentry-Error':message}
    if retry: headers['Retry-After']=str(retry)
    if status==429: headers['X-Sentry-Rate-Limits']=f'{retry}:error;attachment:key:quota_exceeded'
    return JSONResponse({'detail':message},status_code=status,headers=headers)

def filtered(settings: dict, ip: str, payload: bytes) -> bool:
    if ip in settings.get('blocked_ips',[]): return True
    if settings.get('filter_localhost') and (ip in ('127.0.0.1','::1') or b'localhost' in payload): return True
    if settings.get('filter_noise') and any(s in payload for s in (b'ResizeObserver loop',b'chrome-extension://',b'moz-extension://')): return True
    patterns=settings.get('message_globs',[])
    return bool(patterns and any(fnmatch.fnmatch(payload.decode('utf8','replace'),p) for p in patterns))

async def ingest(request: Request) -> Response:
    if request.method=='OPTIONS': return Response(status_code=204,headers=CORS)
    c=request.app.state.container; s=c.settings; pid=request.path_params['project_id']; kind=request.path_params['kind']
    if kind not in ('envelope','store','security'): return error(404,'unknown ingest route')
    try:
        data=await read_body(request,s.INGEST_MAX_ENVELOPE_BYTES)
        envelope=parse_envelope(data,s.INGEST_MAX_EVENT_BYTES,s.INGEST_MAX_ATTACHMENT_BYTES) if kind=='envelope' else None
        key=public_key(request.headers.get('x-sentry-auth',''),request.query_params.get('sentry_key'),envelope.dsn if envelope else None)
        config=await c.keys.get(pid,key) if key else None
        if not config: return error(401,'invalid project key')
        if not config.active: return error(403,'disabled project key')
        ip=request.client.host if request.client else ''
        if kind=='store':
            if len(data)>s.INGEST_MAX_EVENT_BYTES: raise TooLarge('event too large')
            # Legacy JSON требует извлечь event_id; основной envelope путь этого не делает.
            import msgspec
            class Legacy(msgspec.Struct): event_id: str | None = None
            eid=normalize_id(msgspec.json.decode(data,type=Legacy).event_id)
            items=[('event',data,'')]
        elif envelope:
            eid=envelope.event_id; items=[(i.type,bytes(i.payload),i.filename or '') for i in envelope.items]
        else: eid=uuid4().hex; items=[('security',data,'')]
        count=sum(t=='event' for t,_,_ in items)
        retry=c.limiter.local(key,config,count) or (await c.limiter.quota(config,count) if count else 0)
        if retry:
            c.outcomes.add(pid,'error','rate_limited','quota_exceeded',count)
            return error(429,'rate limited',retry)
        entries=[]; now=int(time.time()*1000)
        for item_type,payload,filename in items:
            category=ITEM_HANDLERS.get(item_type,'unknown')
            if item_type not in ('event','attachment'):
                c.outcomes.add(pid,category,'dropped','unsupported'); continue
            if item_type=='event' and filtered(config.settings,ip,payload):
                c.outcomes.add(pid,category,'filtered','project_filter'); continue
            entries.append(Entry(pid,item_type,eid,now,ip,payload,filename))
        if entries: await c.buffer.put(entries)
        return JSONResponse({'id':eid},headers=CORS)
    except TooLarge as exc: return error(413,str(exc))
    except (EnvelopeError,ValueError) as exc:
        c.outcomes.add(pid,'error','invalid','invalid_envelope'); return error(400,str(exc))
    except (RedisError,Full): return error(503,'ingest unavailable',5)
