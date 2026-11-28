"""Сравнительный benchmark Errata и GlitchTip."""

import argparse
import asyncio
import json
import re
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import httpx
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "speed-test" / "comparison"
RAW = OUT / "raw"
CHARTS = OUT / "charts"

ERRATA = "errata-demo"
GLITCHTIP = "glitchtip-bench-web-1"
CONTAINERS = [
    ERRATA,
    GLITCHTIP,
    "errata-backend-postgres-1",
    "errata-backend-valkey-1",
    "glitchtip-bench-postgres-1",
    "glitchtip-bench-valkey-1",
]


def run(command: list[str], check: bool = True) -> str:
    result = subprocess.run(
        command,
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=check,
    )
    return result.stdout.strip()


def json_tail(output: str) -> Any:
    for line in reversed(output.splitlines()):
        line = line.strip()
        if line.startswith("{") or line.startswith("["):
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
    raise ValueError(f"no JSON in output: {output[-500:]}")


def percentile(values: list[float], ratio: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int((len(ordered) - 1) * ratio))]


def prepare_errata(base: str) -> tuple[str, int, str, str, str | None]:
    with httpx.Client(base_url=base, timeout=30) as client:
        login = client.post(
            "/api/0/auth/login/",
            json={"email": "demo@errata.local", "password": "demo-password"},
        )
        login.raise_for_status()
        token = login.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        client.post(
            "/api/0/organizations/",
            json={"name": "Speed Test", "slug": "speed"},
            headers=headers,
        )
        project = client.post(
            "/api/0/organizations/speed/projects/",
            json={"name": "Ingest Bench", "slug": "ingest", "platform": "python"},
            headers=headers,
        )
        if project.status_code == 409:
            projects = client.get("/api/0/organizations/speed/projects/", headers=headers).json()
            project_data = next(item for item in projects if item["slug"] == "ingest")
        else:
            project.raise_for_status()
            project_data = project.json()
        keys = client.get("/api/0/projects/speed/ingest/keys/", headers=headers).json()
        key = next(item for item in keys if item["isActive"])
        issues = client.get(
            "/api/0/organizations/demo/issues/",
            params={"query": "", "project": "web", "limit": 50},
            headers=headers,
        ).json()
        issue = next((item for item in issues if int(item["count"]) > 1), issues[0])
        events = client.get(
            f"/api/0/organizations/demo/issues/{issue['id']}/events/",
            headers=headers,
        ).json()
        event_id = events[0]["eventID"] if events else None
        return token, int(project_data["id"]), key["public"], str(issue["id"]), event_id


def prepare_glitchtip(
    base: str,
    token: str,
    key: str,
    org: str,
) -> tuple[str, str | None]:
    with httpx.Client(base_url=base, timeout=30) as client:
        headers = {"Authorization": f"Bearer {token}"}
        issues = client.get(
            f"/api/0/organizations/{org}/issues/",
            params={"query": "", "limit": 50},
            headers=headers,
        ).json()
        issue = next((item for item in issues if int(item["count"]) > 1), issues[0])
        events = client.get(
            f"/api/0/organizations/{org}/issues/{issue['id']}/events/",
            headers=headers,
        ).json()
        event_id = None
        if events:
            event_id = events[0].get("id") or events[0].get("eventID")
        return str(issue["id"]), event_id


def ingest_levels(name: str, url: str, key: str) -> list[dict[str, Any]]:
    levels = [(1, 500), (5, 1000), (20, 2000), (50, 3000), (100, 3000)]
    warmup = subprocess.run(
        [
            sys.executable,
            "scripts/bench_ingest.py",
            "--url",
            url,
            "--key",
            key,
            "-n",
            "100",
            "--concurrency",
            "5",
        ],
        cwd=ROOT,
        text=True,
        capture_output=True,
        check=True,
    )
    json_tail(warmup.stdout)
    results = []
    for concurrency, count in levels:
        print(f"{name} ingest c={concurrency} n={count}", flush=True)
        result = subprocess.run(
            [
                sys.executable,
                "scripts/bench_ingest.py",
                "--url",
                url,
                "--key",
                key,
                "-n",
                str(count),
                "--concurrency",
                str(concurrency),
            ],
            cwd=ROOT,
            text=True,
            capture_output=True,
            check=True,
        )
        payload = json_tail(result.stdout)
        payload["concurrency"] = concurrency
        results.append(payload)
        print(json.dumps(payload, ensure_ascii=False), flush=True)
    return results


async def measure(
    base: str,
    path: str,
    headers: dict[str, str],
    count: int,
    concurrency: int,
) -> dict[str, Any]:
    semaphore = asyncio.Semaphore(concurrency)
    times: list[float] = []
    statuses: dict[int, int] = {}

    async with httpx.AsyncClient(base_url=base, timeout=30) as client:

        async def worker() -> None:
            async with semaphore:
                started = time.perf_counter()
                response = await client.get(path, headers=headers)
                await response.aread()
                times.append((time.perf_counter() - started) * 1000)
                statuses[response.status_code] = statuses.get(response.status_code, 0) + 1

        started = time.perf_counter()
        await asyncio.gather(*(worker() for _ in range(count)))
        elapsed = time.perf_counter() - started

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


def api_bench(
    base: str,
    token: str,
    endpoints: list[tuple[str, str]],
    count: int,
    concurrency: int,
) -> list[dict[str, Any]]:
    headers = {"Authorization": f"Bearer {token}"}
    results = []
    for name, path in endpoints:
        result = asyncio.run(measure(base, path, headers, count, concurrency))
        result["endpoint"] = name
        results.append(result)
        print(
            f"{name:14} rps={result['rps']:8.1f} "
            f"p50={result['p50_ms']:7.2f} p99={result['p99_ms']:7.2f}",
            flush=True,
        )
    return results


class Sampler:
    def __init__(self) -> None:
        self.stop = threading.Event()
        self.rows: list[dict[str, Any]] = []
        self.phase = "startup"

    def start(self) -> None:
        threading.Thread(target=self._loop, daemon=True).start()

    def finish(self) -> list[dict[str, Any]]:
        self.stop.set()
        return self.rows

    def _loop(self) -> None:
        started = time.monotonic()
        while not self.stop.wait(1.5):
            try:
                output = run(
                    [
                        "docker",
                        "stats",
                        "--no-stream",
                        "--format",
                        "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}",
                    ]
                )
            except subprocess.CalledProcessError:
                continue
            for line in output.splitlines():
                name, cpu, memory = line.split("|")
                if name not in CONTAINERS:
                    continue
                self.rows.append(
                    {
                        "t": round(time.monotonic() - started, 2),
                        "phase": self.phase,
                        "name": name,
                        "cpu": float(cpu.rstrip("%") or 0),
                        "memory_mib": parse_memory(memory),
                    }
                )


def parse_memory(value: str) -> float:
    used = value.split("/")[0].strip().lower()
    match = re.search(r"([\d.]+)\s*([kmgt]?i?b)", used)
    if match is None:
        return 0.0
    number = float(match.group(1))
    unit = match.group(2)
    if unit.startswith("g"):
        return number * 1024
    if unit.startswith("k"):
        return number / 1024
    return number


def charts(
    errata_ingest: list[dict[str, Any]],
    glitch_ingest: list[dict[str, Any]],
    errata_api: list[dict[str, Any]],
    glitch_api: list[dict[str, Any]],
    resources: list[dict[str, Any]],
) -> None:
    CHARTS.mkdir(parents=True, exist_ok=True)
    plt.style.use("dark_background")

    fig, ax = plt.subplots(figsize=(9, 5))
    for name, rows in (("Errata", errata_ingest), ("GlitchTip", glitch_ingest)):
        ax.plot(
            [item["concurrency"] for item in rows],
            [item["rps"] for item in rows],
            marker="o",
            label=name,
        )
    ax.set_xlabel("Конкурентные клиенты")
    ax.set_ylabel("RPS")
    ax.set_title("Ingest throughput: Errata vs GlitchTip")
    ax.grid(alpha=0.25)
    ax.legend()
    fig.tight_layout()
    fig.savefig(CHARTS / "ingest_rps_compare.png", dpi=150)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(9, 5))
    for name, rows in (("Errata", errata_ingest), ("GlitchTip", glitch_ingest)):
        ax.plot(
            [item["concurrency"] for item in rows],
            [item["p99_ms"] for item in rows],
            marker="o",
            label=name,
        )
    ax.set_xlabel("Конкурентные клиенты")
    ax.set_ylabel("p99, мс")
    ax.set_title("Ingest p99: Errata vs GlitchTip")
    ax.grid(alpha=0.25)
    ax.legend()
    fig.tight_layout()
    fig.savefig(CHARTS / "ingest_p99_compare.png", dpi=150)
    plt.close(fig)

    names = [item["endpoint"] for item in errata_api]
    fig, ax = plt.subplots(figsize=(11, 5))
    x = range(len(names))
    ax.bar(
        [i - 0.3 for i in x], [item["p50_ms"] for item in errata_api], width=0.2, label="Errata p50"
    )
    ax.bar(
        [i - 0.1 for i in x], [item["p99_ms"] for item in errata_api], width=0.2, label="Errata p99"
    )
    ax.bar(
        [i + 0.1 for i in x],
        [item["p50_ms"] for item in glitch_api],
        width=0.2,
        label="GlitchTip p50",
    )
    ax.bar(
        [i + 0.3 for i in x],
        [item["p99_ms"] for item in glitch_api],
        width=0.2,
        label="GlitchTip p99",
    )
    ax.set_xticks(list(x), names, rotation=20, ha="right")
    ax.set_ylabel("мс")
    ax.set_title("API latency: Errata vs GlitchTip")
    ax.grid(axis="y", alpha=0.25)
    ax.legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(CHARTS / "api_latency_compare.png", dpi=150)
    plt.close(fig)

    for metric, title, unit in (("cpu", "CPU", "%"), ("memory_mib", "RSS", "MiB")):
        fig, ax = plt.subplots(figsize=(9, 5))
        for container, label in ((ERRATA, "Errata app"), (GLITCHTIP, "GlitchTip app")):
            rows = [row for row in resources if row["name"] == container]
            if rows:
                ax.plot([row["t"] for row in rows], [row[metric] for row in rows], label=label)
        ax.set_xlabel("Время, сек")
        ax.set_ylabel(unit)
        ax.set_title(f"{title}: Errata vs GlitchTip")
        ax.grid(alpha=0.25)
        ax.legend()
        fig.tight_layout()
        fig.savefig(CHARTS / f"resource_{metric}_compare.png", dpi=150)
        plt.close(fig)


def write_report(
    errata_ingest: list[dict[str, Any]],
    glitch_ingest: list[dict[str, Any]],
    errata_api: list[dict[str, Any]],
    glitch_api: list[dict[str, Any]],
) -> None:
    lines = [
        "# Errata vs GlitchTip",
        "",
        "Одинаковый HTTP-ingest-нагрузчик, одинаковые уровни конкурентности, "
        "одинаковые операции API. Оба стека запущены на одном хосте.",
        "",
        "## Ingest",
        "",
        "| Клиенты | Errata RPS | GlitchTip RPS | Errata p99 | GlitchTip p99 |",
        "|---:|---:|---:|---:|---:|",
    ]
    for errata, glitch in zip(errata_ingest, glitch_ingest, strict=True):
        lines.append(
            f"| {errata['concurrency']} | {errata['rps']:.1f} | {glitch['rps']:.1f} | "
            f"{errata['p99_ms']:.1f} мс | {glitch['p99_ms']:.1f} мс |"
        )
    lines.extend(
        [
            "",
            "## API",
            "",
            "| Endpoint | Errata p50 | GlitchTip p50 | Errata p99 | GlitchTip p99 |",
            "|---|---:|---:|---:|---:|",
        ]
    )
    for errata, glitch in zip(errata_api, glitch_api, strict=True):
        lines.append(
            f"| `{errata['endpoint']}` | {errata['p50_ms']:.1f} | {glitch['p50_ms']:.1f} | "
            f"{errata['p99_ms']:.1f} | {glitch['p99_ms']:.1f} |"
        )
    best_errata = max(errata_ingest, key=lambda item: item["rps"])
    best_glitch = max(glitch_ingest, key=lambda item: item["rps"])
    lines.extend(
        [
            "",
            "## Вывод",
            "",
            f"- Максимум Errata: **{best_errata['rps']:.0f} RPS** при "
            f"{best_errata['concurrency']} клиентах.",
            f"- Максимум GlitchTip: **{best_glitch['rps']:.0f} RPS** при "
            f"{best_glitch['concurrency']} клиентах.",
            f"- Отношение ingest RPS: **{best_errata['rps'] / best_glitch['rps']:.2f}×**.",
            "- Сравнение не включает UI, symbolication, очереди алертов и полный набор функций.",
            "- GlitchTip запущен как `all_in_one` на Granian; Errata — как `all` на Granian.",
            "",
            "Графики: `charts/`, сырые данные: `raw/`.",
            "",
        ]
    )
    (OUT / "README.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--errata-url", default="http://127.0.0.1:8010")
    parser.add_argument("--glitchtip-url", default="http://127.0.0.1:8020")
    parser.add_argument("--glitchtip-key", required=True)
    parser.add_argument("--glitchtip-token", required=True)
    parser.add_argument("--glitchtip-org", default="bench-org")
    parser.add_argument("--api-n", type=int, default=200)
    parser.add_argument("--api-concurrency", type=int, default=20)
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    CHARTS.mkdir(parents=True, exist_ok=True)

    errata_token, errata_project, errata_key, errata_issue, errata_event = prepare_errata(
        args.errata_url
    )
    _glitch_issue, glitch_event = prepare_glitchtip(
        args.glitchtip_url,
        args.glitchtip_token,
        args.glitchtip_key,
        args.glitchtip_org,
    )

    sampler = Sampler()
    sampler.start()

    sampler.phase = "ingest"
    errata_ingest = ingest_levels(
        "errata",
        f"{args.errata_url}/api/{errata_project}/envelope/",
        errata_key,
    )
    glitch_ingest = ingest_levels(
        "glitchtip",
        f"{args.glitchtip_url}/api/1/envelope/",
        args.glitchtip_key,
    )
    (RAW / "ingest-errata.json").write_text(json.dumps(errata_ingest, indent=2), encoding="utf-8")
    (RAW / "ingest-glitchtip.json").write_text(
        json.dumps(glitch_ingest, indent=2), encoding="utf-8"
    )

    time.sleep(8)
    sampler.phase = "api"
    errata_api = api_bench(
        args.errata_url,
        errata_token,
        [
            ("issues", "/api/0/organizations/demo/issues/?query=&limit=25&project=web"),
            ("issue_detail", f"/api/0/organizations/demo/issues/{errata_issue}/"),
            ("issue_events", f"/api/0/organizations/demo/issues/{errata_issue}/events/"),
            (
                "event_detail",
                f"/api/0/organizations/demo/issues/{errata_issue}/events/{errata_event}/",
            ),
            ("stats", "/api/0/organizations/demo/stats/"),
        ],
        args.api_n,
        args.api_concurrency,
    )
    glitch_issue_after, glitch_event_after = prepare_glitchtip(
        args.glitchtip_url,
        args.glitchtip_token,
        args.glitchtip_key,
        args.glitchtip_org,
    )
    glitch_event = glitch_event_after or glitch_event
    glitch_api = api_bench(
        args.glitchtip_url,
        args.glitchtip_token,
        [
            ("issues", f"/api/0/organizations/{args.glitchtip_org}/issues/?query=&limit=25"),
            (
                "issue_detail",
                f"/api/0/organizations/{args.glitchtip_org}/issues/{glitch_issue_after}/",
            ),
            (
                "issue_events",
                f"/api/0/organizations/{args.glitchtip_org}/issues/{glitch_issue_after}/events/",
            ),
            (
                "event_detail",
                f"/api/0/organizations/{args.glitchtip_org}/issues/{glitch_issue_after}/events/{glitch_event}/",
            ),
            ("stats", f"/api/0/organizations/{args.glitchtip_org}/stats_v2/"),
        ],
        args.api_n,
        args.api_concurrency,
    )
    (RAW / "api-errata.json").write_text(json.dumps(errata_api, indent=2), encoding="utf-8")
    (RAW / "api-glitchtip.json").write_text(json.dumps(glitch_api, indent=2), encoding="utf-8")

    resources = sampler.finish()
    (RAW / "resources.json").write_text(json.dumps(resources, indent=2), encoding="utf-8")
    (RAW / "meta.json").write_text(
        json.dumps(
            {
                "errata_url": args.errata_url,
                "glitchtip_url": args.glitchtip_url,
                "api_n": args.api_n,
                "api_concurrency": args.api_concurrency,
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    charts(errata_ingest, glitch_ingest, errata_api, glitch_api, resources)
    write_report(errata_ingest, glitch_ingest, errata_api, glitch_api)
    print(f"comparison written to {OUT}", flush=True)


if __name__ == "__main__":
    main()
