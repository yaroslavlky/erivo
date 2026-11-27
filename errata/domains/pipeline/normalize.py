"""Извлечение полей события и нормализация перед агрегацией."""
import hashlib
from datetime import datetime, UTC, timedelta
from dataclasses import dataclass
from uuid import UUID
import msgspec
import orjson
import zstandard
from errata.domains.ingest.buffer import Entry
from errata.domains.pipeline.fingerprint import Group, fingerprint

class RawEvent(msgspec.Struct):
    event_id: str | None = None
    timestamp: str | float | None = None
    platform: str | None = None
    level: str | None = None
    logger: str | None = None
    transaction: str | None = None
    release: str | None = None
    environment: str | None = None
    server_name: str | None = None
    message: str | None = None
    logentry: dict | None = None
    exception: dict | None = None
    fingerprint: list[str] | None = None
    tags: dict | list | None = None
    user: dict | None = None
    request: dict | None = None
    sdk: dict | None = None
    contexts: dict | None = None
    debug_meta: dict | None = None
    dist: str | None = None

@dataclass(frozen=True,slots=True)
class Normalized:
    entry: Entry
    event_id: UUID
    received: datetime
    timestamp: datetime
    group: Group
    level: str
    platform: str
    release: str | None
    environment: str | None
    transaction: str | None
    user_key: str | None
    tags: dict[str,str]
    payload: bytes

    @property
    def hour(self) -> datetime: return self.timestamp.replace(minute=0,second=0,microsecond=0)
    @property
    def receive_hour(self) -> datetime: return self.received.replace(minute=0,second=0,microsecond=0)

def timestamp(value, received: datetime) -> datetime:
    try:
        result=datetime.fromisoformat(value.replace('Z','+00:00')) if isinstance(value,str) else datetime.fromtimestamp(value,UTC)
        if result.tzinfo is None: result=result.replace(tzinfo=UTC)
        result=result.astimezone(UTC)
        return received if result>received+timedelta(minutes=1) else result
    except (ValueError,TypeError,OverflowError,OSError): return received

def normalize(entry: Entry, payload: bytes | None=None) -> Normalized:
    raw=payload if payload is not None else entry.payload
    event=msgspec.json.decode(raw,type=RawEvent)
    data=msgspec.to_builtins(event)
    if event.message: data['message']=event.message[:8192]
    received=datetime.fromtimestamp(entry.received_ms/1000,UTC)
    user=event.user or {}; ip=user.get('ip_address')
    if ip=='{{auto}}':
        user['ip_address']=entry.ip
        original=orjson.loads(raw); original['user']=user; raw=orjson.dumps(original)
    identity=user.get('id') or user.get('email') or user.get('ip_address')
    user_key=hashlib.sha256(str(identity).encode()).hexdigest() if identity else None
    tags={str(k)[:32]:str(v)[:200] for k,v in list(dict(event.tags or {}).items())[:50]}
    for k in ('release','environment','platform','level','server_name','logger','transaction'):
        v=data.get(k)
        if v: tags[k]=str(v)[:200]
    for name in ('browser','os','device'):
        context=(event.contexts or {}).get(name) or {}
        if isinstance(context,dict) and context.get('name'): tags[name]=str(context['name'])[:200]
    return Normalized(entry,UUID(entry.event_id),received,timestamp(event.timestamp,received),fingerprint(data),str(event.level or 'error')[:32],str(event.platform or 'other')[:64],event.release,event.environment,event.transaction,user_key,tags,zstandard.ZstdCompressor(level=3).compress(raw))
