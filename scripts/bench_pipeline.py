"""Измерение persist_batch на отдельной тестовой БД и существующем проекте."""
import argparse,asyncio,time
from uuid import uuid4
import orjson,psutil
from errata.core.settings import Settings
from errata.core.container import Container
from errata.domains.ingest.buffer import Entry
from scripts.bench_ingest import percentile
async def run(args):
    c=Container(Settings()); times=[]; started=time.perf_counter()
    try:
        for offset in range(0,args.n,args.batch):
            batch=[]
            for index in range(offset,min(offset+args.batch,args.n)):
                eid=uuid4().hex; group=0 if index%10<8 else index%1000
                batch.append(Entry(args.project,'event',eid,int(time.time()*1000),'127.0.0.1',orjson.dumps({'event_id':eid,'platform':'python','message':'benchmark','fingerprint':[str(group)],'release':'bench@1','tags':{'region':'eu','request_id':eid}})))
            t=time.perf_counter(); await c.pipeline.persist_batch(batch); times.append((time.perf_counter()-t)*1000)
        elapsed=time.perf_counter()-started
        print(orjson.dumps({'events':args.n,'seconds':elapsed,'eps':args.n/elapsed,'p50_batch_ms':percentile(times,.5),'p99_batch_ms':percentile(times,.99),'rss_mib':psutil.Process().memory_info().rss/1048576}).decode())
    finally: await c.engine.dispose(); await c.redis.aclose()
def main():
    p=argparse.ArgumentParser(); p.add_argument('--project',type=int,required=True); p.add_argument('-n',type=int,default=10000); p.add_argument('--batch',type=int,default=500); asyncio.run(run(p.parse_args()))
if __name__=='__main__': main()
