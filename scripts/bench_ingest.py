"""HTTP-нагрузка на ingest: горячий issue и длинный хвост."""

import argparse
import asyncio
import time
from uuid import uuid4

import httpx
import orjson
import psutil


def envelope(index: int) -> bytes:
    event_id = uuid4().hex
    group = 0 if index % 10 < 8 else index % 1000
    event = orjson.dumps(
        {
            "event_id": event_id,
            "platform": "python",
            "release": "bench@1",
            "environment": "bench",
            "message": f"failure group {group}",
            "fingerprint": [str(group)],
            "tags": {"region": "eu", "request_id": event_id},
            "exception": {
                "values": [
                    {
                        "type": "RuntimeError",
                        "value": "test error",
                        "stacktrace": {
                            "frames": [
                                {
                                    "filename": "app.py",
                                    "function": "run",
                                    "lineno": 42,
                                    "in_app": True,
                                }
                            ]
                        },
                    }
                ]
            },
        }
    )
    return (
        orjson.dumps({"event_id": event_id})
        + b"\n"
        + orjson.dumps({"type": "event", "length": len(event)})
        + b"\n"
        + event
    )


def percentile(values: list[float], value: float) -> float:
    if not values:
        return 0
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int((len(ordered) - 1) * value))]


async def run(args: argparse.Namespace) -> None:
    timings: list[float] = []
    statuses: dict[int, int] = {}
    started = time.perf_counter()
    jobs = iter(range(args.n))

    async with httpx.AsyncClient(
        limits=httpx.Limits(max_connections=args.concurrency),
        timeout=30,
    ) as client:

        async def worker() -> None:
            for index in jobs:
                data = envelope(index)
                moment = time.perf_counter()
                response = await client.post(
                    args.url,
                    params={"sentry_key": args.key},
                    content=data,
                )
                timings.append((time.perf_counter() - moment) * 1000)
                statuses[response.status_code] = statuses.get(response.status_code, 0) + 1

        await asyncio.gather(*(worker() for _ in range(args.concurrency)))

    elapsed = time.perf_counter() - started
    process_rss = psutil.Process(args.pid).memory_info().rss if args.pid else None
    print(
        orjson.dumps(
            {
                "requests": args.n,
                "seconds": elapsed,
                "rps": args.n / elapsed,
                "accepted_rps": statuses.get(200, 0) / elapsed,
                "p50_ms": percentile(timings, 0.5),
                "p95_ms": percentile(timings, 0.95),
                "p99_ms": percentile(timings, 0.99),
                "status": {str(key): value for key, value in statuses.items()},
                "server_rss_mib": process_rss / 1048576 if process_rss else None,
            }
        ).decode()
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--key", required=True)
    parser.add_argument("-n", type=int, default=10000)
    parser.add_argument("--concurrency", type=int, default=100)
    parser.add_argument("--pid", type=int)
    asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
