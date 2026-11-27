"""Команды запуска, создания пользователя и миграции."""
import argparse
import asyncio
import getpass
import logging
import signal
import json
from errata.core.settings import Settings
from errata.core.container import running,Container
from errata.domains.identity.service import create_user

class JsonFormatter(logging.Formatter):
    def format(self,record): return json.dumps({'level':record.levelname,'logger':record.name,'message':record.getMessage(),**({'exception':self.formatException(record.exc_info)} if record.exc_info else {})},ensure_ascii=False)
def configure_logging():
    handler=logging.StreamHandler(); handler.setFormatter(JsonFormatter()); logging.basicConfig(level=logging.INFO,handlers=[handler],force=True)
async def background(settings):
    stop=asyncio.Event(); loop=asyncio.get_running_loop()
    for sig in (signal.SIGTERM,signal.SIGINT): loop.add_signal_handler(sig,stop.set)
    async with running(settings): await stop.wait()
async def user(settings,email,password):
    c=Container(settings)
    try: print(await create_user(c,email,password,True))
    finally: await c.engine.dispose(); await c.redis.aclose()
def main():
    parser=argparse.ArgumentParser(); parser.add_argument('command',choices=['run','create-user','migrate'],default='run',nargs='?'); parser.add_argument('--email'); args=parser.parse_args(); s=Settings(); configure_logging()
    if args.command=='migrate':
        from errata.runners.migrate import main as migrate
        migrate(); return
    if args.command=='create-user':
        email=args.email or input('Email: '); password=getpass.getpass('Password: ')
        if len(password)<8: parser.error('Password must be at least 8 characters')
        asyncio.run(user(s,email,password)); return
    if s.SERVER_ROLE in ('api','all'):
        import uvicorn
        from errata.runners.api import create_app
        uvicorn.run(create_app(s),host=s.HOST,port=s.PORT,loop='uvloop',access_log=False,log_config=None,timeout_graceful_shutdown=60)
    else: asyncio.run(background(s))
if __name__=='__main__': main()
