"""Непрозрачные keyset cursors и Link в стиле Sentry."""
import base64
import orjson
from datetime import datetime
from errata.api.errors import DomainError

def encode(value,identifier:int,previous:bool=False)->str:
    return base64.urlsafe_b64encode(orjson.dumps([value,identifier,previous])).decode().rstrip('=')
def decode(cursor:str,kind:type):
    try:
        v,i,p=orjson.loads(base64.urlsafe_b64decode(cursor+'='*(-len(cursor)%4)))
        return (datetime.fromisoformat(v) if kind is datetime else int(v),int(i),bool(p))
    except (ValueError,TypeError,IndexError) as exc: raise DomainError(400,'invalid_cursor','Invalid cursor') from exc

def links(request,response,previous,next_cursor,has_previous,has_next):
    parts=[]
    for rel,cursor,exists in [('previous',previous,has_previous),('next',next_cursor,has_next)]:
        url=request.url.include_query_params(cursor=cursor or '')
        parts.append(f'<{url}>; rel="{rel}"; results="{str(exists).lower()}"; cursor="{cursor or ""}"')
    response.headers['Link']=', '.join(parts)
