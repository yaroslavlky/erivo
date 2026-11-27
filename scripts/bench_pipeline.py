"""Измерение persist_batch на отдельной тестовой БД и существующем проекте."""

import argparse
import asyncio
import time
from uuid import uuid4

import orjson
import psutil

from errata.core.container import create_container
from errata.core.settings import Settings
from errata.domains.ingest.buffer import Entry
from errata.domains.pipeline.service import IngestPipelineService
from scripts.bench_ingest import percentile


async def run(args: argparse.Namespace) -> None:
    container = create_container(Settings())
    timings: list[float] = []
    started = time.perf_counter()
    try:
        pipeline = await container.get(IngestPipelineService)
        for offset in range(0, args.n, args.batch):
            batch: list[Entry] = []
            for index in range(offset, min(offset + args.batch, args.n)):
                event_id = uuid4().hex
                group = 0 if index % 10 < 8 else index % 1000
                batch.append(
                    Entry(
                        args.project,
                        "event",
                        event_id,
                        int(time.time() * 1000),
                        "127.0.0.1",
                        orjson.dumps(
                            {
                                "event_id": event_id,
                                "platform": "python",
                                "message": "benchmark",
                                "fingerprint": [str(group)],
                                "release": "bench@1",
                                "tags": {
                                    "region": "eu",
                                    "request_id": event_id,
                                },
                            }
                        ),
                    )
                )
            moment = time.perf_counter()
            await pipeline.persist_batch(batch)
            timings.append((time.perf_counter() - moment) * 1000)
        elapsed = time.perf_counter() - started
        print(
            orjson.dumps(
                {
                    "events": args.n,
                    "seconds": elapsed,
                    "eps": args.n / elapsed,
                    "p50_batch_ms": percentile(timings, 0.5),
                    "p99_batch_ms": percentile(timings, 0.99),
                    "rss_mib": psutil.Process().memory_info().rss / 1048576,
                }
            ).decode()
        )
    finally:
        await container.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", type=int, required=True)
    parser.add_argument("-n", type=int, default=10000)
    parser.add_argument("--batch", type=int, default=500)
    asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    main()
