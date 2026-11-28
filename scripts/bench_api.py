"""Нагрузка на management API: RPS и перцентили по эндпоинтам."""

import argparse
import asyncio
import json
import time
from collections import Counter
from typing import Any

import httpx


def percentile(values: list[float], ratio: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int((len(ordered) - 1) * ratio))]


async def measure(
    client: httpx.AsyncClient,
    path: str,
    headers: dict[str, str],
    count: int,
    concurrency: int,
) -> dict[str, Any]:
    semaphore = asyncio.Semaphore(concurrency)
    times: list[float] = []
    statuses: Counter[int] = Counter()

    async def worker() -> None:
        async with semaphore:
            started = time.perf_counter()
            response = await client.get(path, headers=headers)
            await response.aread()
            times.append((time.perf_counter() - started) * 1000)
            statuses[response.status_code] += 1

    started_at = time.perf_counter()
    await asyncio.gather(*(worker() for _ in range(count)))
    elapsed = time.perf_counter() - started_at
    return {
        "path": path,
        "requests": count,
        "concurrency": concurrency,
        "rps": count / elapsed if elapsed else 0,
        "p50_ms": percentile(times, 0.5),
        "p95_ms": percentile(times, 0.95),
        "p99_ms": percentile(times, 0.99),
        "status": {str(key): value for key, value in statuses.items()},
    }


async def run(args: argparse.Namespace) -> list[dict[str, Any]]:
    token = args.token
    if not token:
        async with httpx.AsyncClient(base_url=args.url, timeout=20) as client:
            response = await client.post(
                "/api/0/auth/login/",
                json={"email": args.email, "password": args.password},
            )
            response.raise_for_status()
            token = response.json()["token"]

    headers = {"Authorization": f"Bearer {token}"}
    org = args.org
    issue_id = args.issue_id
    event_id = args.event_id
    endpoints = [
        ("issues", f"/api/0/organizations/{org}/issues/?query=&limit=25&project=web"),
        ("issue_detail", f"/api/0/organizations/{org}/issues/{issue_id}/"),
        ("issue_tags", f"/api/0/organizations/{org}/issues/{issue_id}/tags/"),
        ("issue_events", f"/api/0/organizations/{org}/issues/{issue_id}/events/"),
    ]
    if event_id:
        endpoints.append(
            (
                "event_detail",
                f"/api/0/organizations/{org}/issues/{issue_id}/events/{event_id}/",
            )
        )
    endpoints.append(("stats", f"/api/0/organizations/{org}/stats/"))

    results: list[dict[str, Any]] = []
    async with httpx.AsyncClient(base_url=args.url, timeout=30) as client:
        for name, path in endpoints:
            result = await measure(client, path, headers, args.n, args.concurrency)
            result["endpoint"] = name
            results.append(result)
            print(
                f"{name:14} c={args.concurrency:<3} "
                f"rps={result['rps']:8.1f} p50={result['p50_ms']:7.2f} "
                f"p95={result['p95_ms']:7.2f} p99={result['p99_ms']:7.2f}"
            )
    return results


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8010")
    parser.add_argument("--token")
    parser.add_argument("--email", default="demo@errata.local")
    parser.add_argument("--password", default="demo-password")
    parser.add_argument("--org", default="demo")
    parser.add_argument("--issue-id", required=True)
    parser.add_argument("--event-id")
    parser.add_argument("-n", type=int, default=250)
    parser.add_argument("--concurrency", type=int, default=10)
    parser.add_argument("--out")
    args = parser.parse_args()

    results = asyncio.run(run(args))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as file:
            json.dump(results, file, ensure_ascii=False, indent=2)
    else:
        print(json.dumps(results, ensure_ascii=False))


if __name__ == "__main__":
    main()
