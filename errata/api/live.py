"""SSE и один fanout подписчик на процесс."""
import asyncio
from fastapi import APIRouter,Request
from starlette.responses import StreamingResponse
from errata.api.dependencies import CurrentUser,container
from errata.domains.identity.service import org_access,require_scope
router=APIRouter(tags=['live'])
@router.get('/api/stream/{org}/')
async def stream(org:str,request:Request,user:CurrentUser):
    require_scope(user,'event:read','event:write','event:admin'); c=container(request)
    async with c.sessions() as db: o=await org_access(db,user,org)
    async def generate():
        queue=asyncio.Queue(maxsize=100); c.subscribers[o['id']].add(queue)
        try:
            yield ': connected\n\n'
            while not c.stop.is_set() and not await request.is_disconnected():
                try: data=await asyncio.wait_for(queue.get(),15); yield b'event: batch\ndata: '+data+b'\n\n'
                except TimeoutError: yield ': heartbeat\n\n'
        finally: c.subscribers[o['id']].discard(queue)
    return StreamingResponse(generate(),media_type='text/event-stream',headers={'Cache-Control':'no-cache','X-Accel-Buffering':'no'})
