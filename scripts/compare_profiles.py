"""Compare Lite, Pro and Pro+DuckDB on the same workload.

Each profile runs through docker compose, receives the same events, and is
measured for ingest, management API, analytical query and memory use.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import httpx

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "speed-test" / "profiles.json"
EMAIL = "bench@errata.local"
PASSWORD = "bench-password"
ORG = "bench"
PROJECT = "ingest"

PROFILES: dict[str, dict[str, Any]] = {
    "lite": {
        "compose": ["-f", "compose.lite.yaml"],
        "project": "errata-bench-lite",
        "port": 8101,
        "app": "errata-bench-lite-app-1",
        "db": "errata-bench-lite-app-1",
        "env": {"LITE_PORT": "8101"},
        "engine": "sqlite",
        "service": "app",
    },
    "pro": {
        "compose": ["-f", "compose.yaml", "--profile", "single"],
        "project": "errata-bench-pro",
        "port": 8102,
        "app": "errata-bench-pro-all-1",
        "db": "errata-bench-pro-postgres-1",
        "env": {"APP_PORT": "8102"},
        "engine": "postgres",
        "service": "all",
    },
    "duckdb": {
        "compose": [
            "-f",
            "compose.yaml",
            "-f",
            "compose.analytics.yaml",
            "--profile",
            "single",
        ],
        "project": "errata-bench-duckdb",
        "port": 8103,
        "app": "errata-bench-duckdb-all-1",
        "db": "errata-bench-duckdb-postgres-1",
        "env": {"APP_PORT": "8103"},
        "engine": "duckdb",
        "service": "all",
    },
}

SEED = r'''
import asyncio
import json
import statistics
import time
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text

from errata.core.db import Database
from errata.core.settings import Settings
from errata.core.sql import insert_for
from errata.domains.issues.models import Issue, IssueStatBucket
from errata.domains.outcomes.models import Outcome
from errata.domains.projects.models import Project

QUERY = """
SELECT o.bucket, o.category, o.outcome, o.reason, sum(o.count) AS total
FROM outcomes o
JOIN projects p ON p.id = o.project_id
WHERE p.organization_id = :org
GROUP BY o.bucket, o.category, o.outcome, o.reason
ORDER BY o.bucket
"""


async def main() -> dict[str, object]:
    settings = Settings()
    database = Database(settings)
    try:
        async with database.transaction() as session:
            organization_id = await session.scalar(
                select(Project.organization_id).where(Project.slug == "ingest")
            )
            existing = set(
                (
                    await session.scalars(
                        select(Project.slug).where(Project.organization_id == organization_id)
                    )
                ).all()
            )
            missing = [
                {
                    "organization_id": organization_id,
                    "slug": f"bench-{index}",
                    "name": f"Bench {index}",
                    "platform": "python",
                    "issue_counter": 0,
                    "settings": {},
                    "is_active": True,
                }
                for index in range(1, 20)
                if f"bench-{index}" not in existing
            ]
            if missing:
                await session.execute(
                    insert_for(session, Project).values(missing).on_conflict_do_nothing()
                )
            await session.flush()
            projects = list(
                (
                    await session.scalars(
                        select(Project.id)
                        .where(Project.organization_id == organization_id)
                        .order_by(Project.id)
                        .limit(20)
                    )
                ).all()
            )

            base = datetime.now(UTC).replace(
                hour=0, minute=0, second=0, microsecond=0
            ) - timedelta(days=30)
            categories = ("error", "default", "transaction", "log")
            rows: list[dict[str, object]] = []
            for index in range(300_000):
                rows.append(
                    {
                        "project_id": projects[index % len(projects)],
                        "bucket": base
                        + timedelta(minutes=(index // len(projects)) % 50_000),
                        "category": categories[index % len(categories)],
                        "outcome": "accepted",
                        "reason": "bench",
                        "count": 1,
                    }
                )
                if len(rows) == 4_000:
                    await session.execute(
                        insert_for(session, Outcome).values(rows).on_conflict_do_nothing()
                    )
                    rows.clear()
            if rows:
                await session.execute(
                    insert_for(session, Outcome).values(rows).on_conflict_do_nothing()
                )

            issue = await session.scalar(select(Issue).limit(1))
            bucket_rows = [
                {
                    "issue_id": issue.id,
                    "bucket": base + timedelta(hours=index),
                    "count": index % 7,
                }
                for index in range(720)
            ]
            await session.execute(
                insert_for(session, IssueStatBucket)
                .values(bucket_rows)
                .on_conflict_do_nothing()
            )

        timings: list[float] = []
        for _ in range(5):
            async with database.analytics_session() as session:
                started = time.perf_counter()
                result = (await session.execute(text(QUERY), {"org": organization_id})).all()
                timings.append((time.perf_counter() - started) * 1000)
        async with database.session() as session:
            outcomes = await session.scalar(select(func.count()).select_from(Outcome))
        return {
            "outcome_rows": int(outcomes or 0),
            "analytics_rows": len(result),
            "analytics_ms": statistics.median(timings),
            "analytics_all_ms": timings,
        }
    finally:
        await database.dispose()


print(json.dumps(asyncio.run(main())))
'''


def run(command: list[str], *, env: dict[str, str] | None = None, check: bool = True) -> str:
    merged = os.environ.copy()
    if env:
        merged.update(env)
    result = subprocess.run(
        command,
        cwd=ROOT,
        env=merged,
        text=True,
        capture_output=True,
        check=check,
    )
    return result.stdout.strip()


def compose(profile: dict[str, Any], *args: str, check: bool = True) -> str:
    env = {
        "ENABLE_USER_REGISTRATION": "true",
        "SECRET_KEY": "bench-secret",
        "PUBLIC_URL": f"http://127.0.0.1:{profile['port']}",
        **profile["env"],
    }
    return run(
        ["docker", "compose", *profile["compose"], "-p", profile["project"], *args],
        env=env,
        check=check,
    )


def wait_ready(port: int, timeout: float = 120) -> None:
    started = time.monotonic()
    while time.monotonic() - started < timeout:
        try:
            response = httpx.get(f"http://127.0.0.1:{port}/health/ready", timeout=2)
            if response.status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(2)
    raise RuntimeError(f"profile on port {port} did not become ready")


def setup(port: int) -> tuple[int, str]:
    client = httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=20)
    client.post(
        "/api/0/auth/register/",
        json={"email": EMAIL, "password": PASSWORD},
    )
    login = client.post("/api/0/auth/login/", json={"email": EMAIL, "password": PASSWORD})
    login.raise_for_status()
    headers = {"Authorization": f"Bearer {login.json()['token']}"}
    organization = client.post(
        "/api/0/organizations/",
        json={"name": "Bench", "slug": ORG},
        headers=headers,
    )
    if organization.status_code not in (201, 409):
        organization.raise_for_status()
    project = client.post(
        f"/api/0/organizations/{ORG}/projects/",
        json={"name": "Ingest Bench", "slug": PROJECT, "platform": "python"},
        headers=headers,
    )
    if project.status_code == 201:
        project_id = int(project.json()["id"])
    else:
        projects = client.get(f"/api/0/organizations/{ORG}/projects/", headers=headers).json()
        project_id = int(next(item for item in projects if item["slug"] == PROJECT)["id"])
    keys = client.get(f"/api/0/projects/{ORG}/{PROJECT}/keys/", headers=headers).json()
    key = next(item for item in keys if item["isActive"])["public"]
    return project_id, key


def db_count(profile: dict[str, Any], table: str) -> int:
    if profile["engine"] == "sqlite":
        output = run(
            [
                "docker",
                "exec",
                profile["db"],
                "python",
                "-c",
                "import sqlite3;print(sqlite3.connect('/data/errata.db')"
                f".execute('select count(*) from {table}').fetchone()[0])",
            ]
        )
    else:
        output = run(
            [
                "docker",
                "exec",
                profile["db"],
                "psql",
                "-U",
                "errata",
                "-d",
                "errata",
                "-tAc",
                f"select count(*) from {table}",
            ]
        )
    return int(output)


def wait_events(profile: dict[str, Any], expected: int, timeout: float = 180) -> None:
    started = time.monotonic()
    seen = 0
    while time.monotonic() - started < timeout:
        try:
            seen = db_count(profile, "event_receipts")
        except Exception:
            seen = 0
        if seen >= expected:
            return
        time.sleep(2)
    raise RuntimeError(f"pipeline drained only {seen}/{expected} receipts")


def parse_json_tail(output: str) -> Any:
    for line in reversed(output.splitlines()):
        line = line.strip()
        if line.startswith("{"):
            return json.loads(line)
    raise ValueError(f"no JSON in output: {output[-500:]}")


def memory(profile: dict[str, Any]) -> dict[str, float]:
    output = run(["docker", "stats", "--no-stream", "--format", "{{json .}}"])
    result: dict[str, float] = {}
    for line in output.splitlines():
        item = json.loads(line)
        name = item["Name"]
        if not name.startswith(profile["project"]):
            continue
        usage = item["MemUsage"].split("/")[0].strip()
        match = re.match(r"([\d.]+)\s*([KMGT]?i?B)?", usage)
        if match is None:
            continue
        value = float(match[1])
        unit = (match[2] or "B").lower()
        if unit.startswith("gib"):
            value *= 1024
        elif unit.startswith("kib"):
            value /= 1024
        elif unit in ("b", "bytes"):
            value /= 1024 * 1024
        result[name] = round(value, 1)
    return result


def storage(profile: dict[str, Any]) -> int:
    if profile["engine"] == "sqlite":
        output = run(
            [
                "docker",
                "exec",
                profile["db"],
                "sh",
                "-c",
                "du -sb /data/errata.db* | awk '{s+=$1} END {print s}'",
            ]
        )
    else:
        output = run(
            [
                "docker",
                "exec",
                profile["db"],
                "psql",
                "-U",
                "errata",
                "-d",
                "errata",
                "-tAc",
                "select pg_database_size('errata')",
            ]
        )
    return int(output)


def analytics(profile: dict[str, Any]) -> dict[str, object]:
    result = subprocess.run(
        ["docker", "exec", "-i", profile["app"], "python", "-"],
        input=SEED,
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=True,
    )
    return parse_json_tail(result.stdout)


def measure(profile: dict[str, Any], args: argparse.Namespace) -> dict[str, Any]:
    compose(profile, "down", "-v", "--remove-orphans", check=False)
    compose(profile, "up", "-d", "--build", profile["service"])
    wait_ready(profile["port"])
    project_id, key = setup(profile["port"])

    ingest = parse_json_tail(
        run(
            [
                sys.executable,
                "-m",
                "scripts.bench_ingest",
                "--url",
                f"http://127.0.0.1:{profile['port']}/api/{project_id}/envelope/",
                "--key",
                key,
                "-n",
                str(args.events),
                "--concurrency",
                str(args.concurrency),
            ]
        )
    )
    accepted = int(ingest["status"].get("200", 0))
    wait_events(profile, accepted)

    client = httpx.Client(base_url=f"http://127.0.0.1:{profile['port']}", timeout=20)
    token = client.post("/api/0/auth/login/", json={"email": EMAIL, "password": PASSWORD}).json()[
        "token"
    ]
    headers = {"Authorization": f"Bearer {token}"}
    issues = client.get(f"/api/0/organizations/{ORG}/issues/", headers=headers).json()
    issue_id = str(issues[0]["id"])
    events = client.get(f"/api/0/issues/{issue_id}/events/", headers=headers).json()
    event_id = str(events[0]["eventID"]) if events else None

    report = OUT.with_name(f"{profile['project']}-api.json")
    command = [
        sys.executable,
        "-m",
        "scripts.bench_api",
        "--url",
        f"http://127.0.0.1:{profile['port']}",
        "--email",
        EMAIL,
        "--password",
        PASSWORD,
        "--org",
        ORG,
        "--issue-id",
        issue_id,
        "-n",
        str(args.api_requests),
        "--concurrency",
        str(args.api_concurrency),
        "--out",
        str(report),
    ]
    if event_id:
        command.extend(["--event-id", event_id])
    run(command)
    api = json.loads(report.read_text())

    analytics_result = analytics(profile)
    return {
        "profile": profile["project"],
        "engine": profile["engine"],
        "ingest": ingest,
        "pipeline_receipts": db_count(profile, "event_receipts"),
        "stored_events": db_count(profile, "events"),
        "api": api,
        "analytics": analytics_result,
        "memory_mib": memory(profile),
        "storage_bytes": storage(profile),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", choices=sorted(PROFILES), action="append")
    parser.add_argument("--events", type=int, default=3000)
    parser.add_argument("--concurrency", type=int, default=30)
    parser.add_argument("--api-requests", type=int, default=120)
    parser.add_argument("--api-concurrency", type=int, default=10)
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()

    selected = args.profile or sorted(PROFILES)
    results: list[dict[str, Any]] = []
    for name in selected:
        print(f"=== {name} ===", flush=True)
        result = measure(PROFILES[name], args)
        results.append(result)
        print(json.dumps(result, ensure_ascii=False, indent=2), flush=True)
        if not args.keep:
            compose(PROFILES[name], "down", "-v", check=False)

    previous = json.loads(OUT.read_text()) if OUT.exists() else []
    merged = {item["profile"]: item for item in previous}
    merged.update({item["profile"]: item for item in results})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(list(merged.values()), ensure_ascii=False, indent=2))
    print(f"written {OUT}", flush=True)
    from scripts.chart_profiles import main as chart_main

    chart_main()


if __name__ == "__main__":
    main()
