"""Настоящие PostgreSQL/Valkey; Docker обязателен. Проверяет receipt и HTTP API."""
import os
from uuid import uuid4
import pytest
import httpx
import orjson
from testcontainers.postgres import PostgresContainer
from testcontainers.redis import RedisContainer
from alembic import command
from alembic.config import Config
from errata.core.settings import Settings
from errata.runners.api import create_app
from errata.domains.identity.service import create_user
from errata.core.db import one
pytestmark=pytest.mark.integration

@pytest.fixture(scope='module')
def services():
    with PostgresContainer('postgres:17-alpine',driver='asyncpg') as pg, RedisContainer('valkey/valkey:8-alpine') as redis:
        db=pg.get_connection_url(); url=f'redis://{redis.get_container_host_ip()}:{redis.get_exposed_port(6379)}/0'
        previous=os.environ.get('DATABASE_URL'); os.environ['DATABASE_URL']=db
        command.upgrade(Config('alembic.ini'),'head')
        try: yield db,url
        finally:
            if previous is None: os.environ.pop('DATABASE_URL',None)
            else: os.environ['DATABASE_URL']=previous

async def test_ingest_pipeline_and_repeat(services,tmp_path):
    db,url=services; settings=Settings(DATABASE_URL=db,VALKEY_URL=url,SERVER_ROLE='api',FILE_STORAGE_PATH=str(tmp_path),STORE_PER_ISSUE_HOURLY=1)
    app=create_app(settings)
    async with app.router.lifespan_context(app):
        c=app.state.container
        await create_user(c,'test@example.com','secure-password',True)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://test') as client:
            login=await client.post('/api/0/auth/login/',json={'email':'test@example.com','password':'secure-password'})
            headers={'Authorization':'Bearer '+login.json()['token']}
            org=await client.post('/api/0/organizations/',json={'name':'Test','slug':'test'},headers=headers); assert org.status_code==201,org.text
            project=await client.post('/api/0/organizations/test/projects/',json={'name':'App','slug':'app'},headers=headers); assert project.status_code==201,project.text
            p=project.json(); key=p['keys'][0]['public']; pid=p['id']
            for i in range(2):
                eid=uuid4().hex; event=orjson.dumps({'event_id':eid,'message':'failure','release':'1','tags':{'stage':'test'}})
                envelope=orjson.dumps({'event_id':eid})+b'\n'+orjson.dumps({'type':'event','length':len(event)})+b'\n'+event
                result=await client.post(f'/api/{pid}/envelope/?sentry_key={key}',content=envelope); assert result.status_code==200,result.text
            batch=await c.buffer.take(500,100)
            assert len(batch)==2
            await c.pipeline.persist_batch(batch); await c.pipeline.persist_batch(batch); await c.buffer.ack(batch)
            issues=await client.get('/api/0/organizations/test/issues/',headers=headers); assert issues.status_code==200,issues.text
            assert len(issues.json())==1 and issues.json()[0]['count']=='2'
            async with c.sessions() as session:
                assert (await one(session,'SELECT count(*) AS n FROM events'))['n']==1
                assert (await one(session,'SELECT count(*) AS n FROM event_receipts'))['n']==2
