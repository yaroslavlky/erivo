"""Build charts and a markdown report from speed-test/profiles.json."""

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "speed-test" / "profiles.json"
CHARTS = ROOT / "speed-test" / "charts"
REPORT = ROOT / "speed-test" / "profiles.md"

ORDER = ["errata-bench-lite", "errata-bench-pro", "errata-bench-duckdb"]
LABELS = {
    "errata-bench-lite": "Lite\nSQLite",
    "errata-bench-pro": "Pro\nPostgres+Valkey",
    "errata-bench-duckdb": "Pro+DuckDB\nPostgres+Valkey+DuckDB",
}
COLORS = ["#61afef", "#98c379", "#e5c07b"]
ENDPOINT_LABELS = {
    "issues": "issues",
    "issue_detail": "issue detail",
    "issue_tags": "issue tags",
    "issue_events": "issue events",
    "event_detail": "event detail",
    "stats": "org stats",
}


def load() -> list[dict[str, Any]]:
    data = {item["profile"]: item for item in json.loads(DATA.read_text())}
    return [data[name] for name in ORDER if name in data]


def annotate(ax: Any, bars: Any, values: list[float], suffix: str = "") -> None:
    for bar, value in zip(bars, values, strict=True):
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height(),
            f"{value:.1f}{suffix}",
            ha="center",
            va="bottom",
            fontsize=8,
            color="white",
        )


def style(ax: Any, title: str, ylabel: str) -> None:
    ax.set_title(title)
    ax.set_ylabel(ylabel)
    ax.grid(axis="y", alpha=0.25)
    ax.set_axisbelow(True)


def chart_ingest(items: list[dict[str, Any]]) -> None:
    names = [LABELS[item["profile"]] for item in items]
    rps = [item["ingest"]["rps"] for item in items]
    p99 = [item["ingest"]["p99_ms"] for item in items]

    fig, axes = plt.subplots(1, 2, figsize=(12, 5))
    bars = axes[0].bar(names, rps, color=COLORS)
    annotate(axes[0], bars, rps)
    style(axes[0], "Ingest throughput", "запросов/сек")
    axes[0].set_ylim(0, max(rps) * 1.18)

    bars = axes[1].bar(names, p99, color=COLORS)
    annotate(axes[1], bars, p99, " ms")
    style(axes[1], "Ingest p99", "мс")
    axes[1].set_ylim(0, max(p99) * 1.2)

    fig.suptitle("Ingest: 2000 событий, конкурентность 30")
    fig.tight_layout()
    fig.savefig(CHARTS / "profiles_ingest.png", dpi=150)
    plt.close(fig)


def api_matrix(items: list[dict[str, Any]]) -> tuple[list[str], dict[str, dict[str, Any]]]:
    endpoints: list[str] = []
    matrix: dict[str, dict[str, Any]] = {}
    for item in items:
        row = {entry["endpoint"]: entry for entry in item["api"]}
        matrix[item["profile"]] = row
        for name in row:
            if name not in endpoints:
                endpoints.append(name)
    return endpoints, matrix


def chart_api(items: list[dict[str, Any]]) -> None:
    endpoints, matrix = api_matrix(items)
    labels = [ENDPOINT_LABELS.get(name, name) for name in endpoints]
    width = 0.8 / max(len(items), 1)
    x = range(len(endpoints))

    for metric, title, suffix in (
        ("rps", "Management API throughput", ""),
        ("p99_ms", "Management API p99", " ms"),
    ):
        fig, ax = plt.subplots(figsize=(13, 5.5))
        values: list[float] = []
        for index, item in enumerate(items):
            row = matrix[item["profile"]]
            data = [row.get(name, {}).get(metric, 0) for name in endpoints]
            values.extend(data)
            offset = (index - (len(items) - 1) / 2) * width
            bars = ax.bar(
                [position + offset for position in x],
                data,
                width=width,
                label=LABELS[item["profile"]].replace("\n", " "),
                color=COLORS[index],
            )
            if metric == "rps":
                annotate(ax, bars, data, suffix)
            else:
                annotate(ax, bars, data, suffix)
        ax.set_xticks(list(x), labels)
        style(ax, title, "запросов/сек" if metric == "rps" else "мс")
        ax.set_ylim(0, max(values) * 1.2)
        ax.legend(fontsize=8)
        fig.tight_layout()
        name = "rps" if metric == "rps" else "p99"
        fig.savefig(CHARTS / f"profiles_api_{name}.png", dpi=150)
        plt.close(fig)


def memory_parts(item: dict[str, Any]) -> tuple[float, float, float]:
    app = db = valkey = 0.0
    for name, value in item["memory_mib"].items():
        if "postgres" in name:
            db += value
        elif "valkey" in name:
            valkey += value
        else:
            app += value
    return app, db, valkey


def chart_resources(items: list[dict[str, Any]]) -> None:
    names = [LABELS[item["profile"]] for item in items]
    analytics = [item["analytics"]["analytics_ms"] for item in items]
    storage = [item["storage_bytes"] / 1024 / 1024 for item in items]
    app = [memory_parts(item)[0] for item in items]
    db = [memory_parts(item)[1] for item in items]
    valkey = [memory_parts(item)[2] for item in items]

    fig, axes = plt.subplots(1, 3, figsize=(15, 5))
    bars = axes[0].bar(names, analytics, color=COLORS)
    annotate(axes[0], bars, analytics, " ms")
    style(axes[0], "Аналитика: 300k строк", "мс")
    axes[0].set_ylim(0, max(analytics) * 1.2)

    positions = range(len(items))
    axes[1].bar(positions, app, label="app", color="#61afef")
    axes[1].bar(positions, db, bottom=app, label="postgres", color="#e5c07b")
    axes[1].bar(
        positions,
        valkey,
        bottom=[app[i] + db[i] for i in positions],
        label="valkey",
        color="#98c379",
    )
    axes[1].set_xticks(list(positions), names)
    style(axes[1], "RSS контейнеров", "MiB")
    axes[1].legend(fontsize=8)

    bars = axes[2].bar(names, storage, color=COLORS)
    annotate(axes[2], bars, storage, " MiB")
    style(axes[2], "Размер данных", "MiB")
    axes[2].set_ylim(0, max(storage) * 1.2)

    fig.tight_layout()
    fig.savefig(CHARTS / "profiles_resources.png", dpi=150)
    plt.close(fig)


def write_report(items: list[dict[str, Any]]) -> None:
    lines = [
        "# Сравнение профилей Errata",
        "",
        "Lite, Pro и Pro+pg_duckdb на одинаковой нагрузке. "
        "Визуализация построена из [`profiles.json`](profiles.json).",
        "",
        "## Ingest",
        "",
        "![Ingest](charts/profiles_ingest.png)",
        "",
        "| Профиль | RPS | p50, мс | p95, мс | p99, мс |",
        "| --- | ---: | ---: | ---: | ---: |",
    ]
    for item in items:
        ingest = item["ingest"]
        lines.append(
            f"| {LABELS[item['profile']].replace(chr(10), ' ')} | {ingest['rps']:.0f} | "
            f"{ingest['p50_ms']:.1f} | {ingest['p95_ms']:.1f} | {ingest['p99_ms']:.1f} |"
        )
    lines.extend(
        [
            "",
            "## Management API",
            "",
            "По 100 запросов на эндпоинт, конкурентность 10.",
            "",
            "![API RPS](charts/profiles_api_rps.png)",
            "",
            "![API p99](charts/profiles_api_p99.png)",
            "",
        ]
    )
    endpoints, matrix = api_matrix(items)
    headers = " | ".join(ENDPOINT_LABELS.get(name, name) for name in endpoints)
    lines.append(f"| Профиль | {headers} |")
    lines.append("| --- | " + " | ".join("---:" for _ in endpoints) + " |")
    for item in items:
        cells = " | ".join(
            f"{matrix[item['profile']].get(name, {}).get('rps', 0):.0f}" for name in endpoints
        )
        lines.append(f"| {LABELS[item['profile']].replace(chr(10), ' ')} | {cells} |")
    lines.extend(
        [
            "",
            "RPS по эндпоинтам. Для p99 смотрите график выше.",
            "",
            "## Аналитика и ресурсы",
            "",
            "![Resources](charts/profiles_resources.png)",
            "",
            "| Профиль | Аналитика 300k, мс | RSS app, MiB | "
            "RSS БД, MiB | RSS Valkey, MiB | Данные, MiB |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        ]
    )
    for item in items:
        app, db, valkey = memory_parts(item)
        lines.append(
            f"| {LABELS[item['profile']].replace(chr(10), ' ')} | "
            f"{item['analytics']['analytics_ms']:.0f} | {app:.0f} | {db:.0f} | "
            f"{valkey:.0f} | {item['storage_bytes'] / 1024 / 1024:.1f} |"
        )
    lines.extend(
        [
            "",
            "## Как читать",
            "",
            "- Ingest и обычные API почти не отличаются: "
            "доминирует не база, а один процесс приложения.",
            "- pg_duckdb ускоряет `GROUP BY` на 300k строк примерно в 1.7 раза, "
            "но добавляет память PostgreSQL.",
            "- Пока аналитических строк мало, DuckDB проигрывает обычному PostgreSQL "
            "на маленьких запросах.",
            "- Lite дешевле по инфраструктуре, но хуже держит p99 списка issues.",
            "",
            "Замеры локальные, без ограничения CPU/RAM и без TLS/reverse proxy. "
            "Это ориентир, не SLA.",
            "",
        ]
    )
    REPORT.write_text("\n".join(lines))


def main() -> None:
    CHARTS.mkdir(parents=True, exist_ok=True)
    plt.style.use("dark_background")
    items = load()
    chart_ingest(items)
    chart_api(items)
    chart_resources(items)
    write_report(items)
    print(f"charts: {CHARTS}")
    print(f"report: {REPORT}")


if __name__ == "__main__":
    main()
