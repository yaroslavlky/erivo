"""HTTP нагрузка с горячим issue и длинным хвостом."""
import argparse,asyncio,time,random,statistics
from uuid import uuid4
import httpx,orjson,psutil

def envelope(index:int)->bytes:
    eid=uuid4().hex; group=0 if index%10<8 else index%1000
    event=orjson.dumps({'event_id':eid,'platform':'python','release':'bench@1','environment':'bench','message':f'failure group {group}','fingerprint':[str(group)],'tags':{'region':'eu','request_id':eid},'exception':{'values':[{'type':'RuntimeError','value':'test error','stacktrace':{'frames':[{'filename':'app.py','function':'run','lineno':42,'in_app':True}]}}]}})
    return orjson.dumps({'event_id':eid})+b'\n'+orjson.dumps({'type':'event','length':len(event)})+b'\n'+event

def percentile(values,p): return sorted(values)[min(len(values)-1,int((len(values)-1)*p))] if values else 0
async def run(args):
    timings=[]; statuses={}; started=time.perf_counter(); jobs=iter(range(args.n))
    async with httpx.AsyncClient(limits=httpx.Limits(max_connections=args.concurrency),timeout=30) as client:
        async def worker():
            for index in jobs:
                data=envelope(index); t=time.perf_counter()
                response=await client.post(args.url,params={'sentry_key':args.key},content=data)
                timings.append((time.perf_counter()-t)*1000); statuses[response.status_code]=statuses.get(response.status_code,0)+1
        await asyncio.gather(*(worker() for _ in range(args.concurrency)))
    elapsed=time.perf_counter()-started
    print(orjson.dumps({'requests':args.n,'seconds':elapsed,'rps':args.n/elapsed,'accepted_rps':statuses.get(200,0)/elapsed,'p50_ms':percentile(timings,.5),'p99_ms':percentile(timings,.99),'status':{str(k):v for k,v in statuses.items()},'server_rss_mib':psutil.Process(args.pid).memory_info().rss/1048576 if args.pid else None}).decode())
def main():
    parser=argparse.ArgumentParser(); parser.add_argument('--url',required=True); parser.add_argument('--key',required=True); parser.add_argument('-n',type=int,default=10000); parser.add_argument('--concurrency',type=int,default=100); parser.add_argument('--pid',type=int); asyncio.run(run(parser.parse_args()))
if __name__=='__main__': main()
