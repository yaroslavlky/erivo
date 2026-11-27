"""ASGI factory: I/O только в lifespan."""
from contextlib import asynccontextmanager
from fastapi import FastAPI,Request
from starlette.routing import Route
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import PlainTextResponse,JSONResponse
from prometheus_client import generate_latest,CONTENT_TYPE_LATEST
from errata.core.settings import Settings
from errata.core.container import running
from errata.core.db import execute
from errata.api.errors import install_errors,DomainError
from errata.api.live import router as live_router
from errata.domains.ingest.controller import ingest
from errata.domains.identity.controller import router as identity
from errata.domains.organizations.controller import router as organizations
from errata.domains.projects.controller import router as projects
from errata.domains.issues.controller import router as issues
from errata.domains.events.controller import router as events
from errata.domains.releases.controller import router as releases
from errata.domains.alerts.controller import router as alerts
from errata.domains.outcomes.controller import router as outcomes
import hmac

def operation_id(route): return (route.tags[0] if route.tags else 'system')+'_'+route.name+'_'+str(abs(__import__('zlib').crc32(route.path.encode())))
def create_app(settings:Settings|None=None)->FastAPI:
    settings=settings or Settings()
    @asynccontextmanager
    async def lifespan(app):
        async with running(settings) as c:
            app.state.container=c; yield
    app=FastAPI(title='Errata',version='0.1.0',lifespan=lifespan,docs_url='/docs' if settings.ENABLE_DOCS else None,openapi_url='/openapi.json' if settings.ENABLE_DOCS else None,redoc_url=None,generate_unique_id_function=operation_id)
    for router in (identity,organizations,projects,issues,events,releases,alerts,outcomes): app.include_router(router,prefix='/api/0')
    app.include_router(live_router); install_errors(app)
    # SDK CORS is emitted by raw routes; management has configured origins.
    class ManagementCors:
        def __init__(self,app): self.app=app; self.cors=CORSMiddleware(app,allow_origins=settings.FRONTEND_ORIGINS,allow_methods=['*'],allow_headers=['*'],expose_headers=['Link'])
        async def __call__(self,scope,receive,send):
            path=scope.get('path',''); parts=path.split('/')
            raw=len(parts)>=4 and parts[1]=='api' and parts[2].isdigit() and parts[2]!='0' and parts[3] in ('envelope','store','security')
            await (self.app if raw else self.cors)(scope,receive,send)
    app.add_middleware(ManagementCors)
    @app.get('/health/live')
    async def health_live()->dict: return {'status':'ok'}
    @app.get('/health/ready')
    async def health_ready(request:Request):
        c=request.app.state.container
        try:
            async with c.sessions() as db: await execute(db,'SELECT 1')
            await c.redis.ping()
        except Exception: return JSONResponse({'status':'unavailable'},503)
        return {'status':'ok'}
    @app.get('/metrics',include_in_schema=False)
    async def metrics(request:Request):
        if not settings.METRICS_TOKEN or not hmac.compare_digest(request.headers.get('authorization',''),'Bearer '+settings.METRICS_TOKEN): raise DomainError(401,'unauthorized','Metrics token required')
        stats=await request.app.state.container.buffer.stats()
        values=generate_latest().decode()+'\n'+''.join(f'errata_stream_{k} {v}\n' for k,v in stats.items())
        return PlainTextResponse(values,media_type=CONTENT_TYPE_LATEST)
    @app.get('/api/0/')
    async def api_root()->dict: return {'version':'0','auth':None}
    def raw_endpoint(kind):
        async def endpoint(request):
            request.path_params['kind']=kind
            return await ingest(request)
        return endpoint
    for kind in ('envelope','store','security'):
        for suffix in ('','/'):
            app.router.routes.append(Route('/api/{project_id:int}/'+kind+suffix,raw_endpoint(kind),methods=['POST','OPTIONS']))
    return app
