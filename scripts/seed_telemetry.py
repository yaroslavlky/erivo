"""Отправить в стенд телеметрические envelope items для проверки UI."""

import argparse
import time
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import orjson


def envelope(item_type: str, payload: dict[str, object]) -> bytes:
    body = orjson.dumps(payload)
    event_id = str(payload.get("event_id") or uuid4().hex)
    return (
        orjson.dumps({"event_id": event_id})
        + b"\n"
        + orjson.dumps({"type": item_type, "length": len(body)})
        + b"\n"
        + body
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8010")
    args = parser.parse_args()
    base = args.url.rstrip("/")
    with httpx.Client(base_url=base, timeout=30) as client:
        login = client.post(
            "/api/0/auth/login/",
            json={"email": "demo@errata.local", "password": "demo-password"},
        )
        login.raise_for_status()
        headers = {"Authorization": f"Bearer {login.json()['token']}"}
        projects = client.get("/api/0/organizations/demo/projects/", headers=headers).json()
        now = datetime.now(UTC)
        for project in projects:
            slug = project["slug"]
            keys = client.get(
                f"/api/0/projects/demo/{slug}/keys/",
                headers=headers,
            ).json()
            key = next(item for item in keys if item["isActive"])
            project_id = project["id"]
            base_url = f"/api/{project_id}/envelope/?sentry_key={key['public']}"
            for index in range(3):
                started = now - timedelta(minutes=index * 3 + 1)
                transaction = {
                    "event_id": uuid4().hex,
                    "type": "transaction",
                    "transaction": f"GET /{slug}/checkout/{index}",
                    "start_timestamp": started.isoformat(),
                    "timestamp": (started + timedelta(milliseconds=180 + index * 40)).isoformat(),
                    "platform": project.get("platform") or "python",
                    "release": f"{slug}@1.0.0",
                    "environment": "demo",
                    "contexts": {
                        "trace": {
                            "trace_id": uuid4().hex,
                            "span_id": uuid4().hex[:16],
                            "op": "http.server",
                            "status": "ok" if index != 1 else "internal_error",
                        }
                    },
                    "measurements": {"lcp": {"value": 120 + index * 12, "unit": "millisecond"}},
                    "tags": {"region": "eu", "feature": "checkout"},
                    "spans": [
                        {
                            "span_id": uuid4().hex[:16],
                            "op": "db.query",
                            "description": "SELECT cart",
                            "start_timestamp": started.isoformat(),
                            "timestamp": (started + timedelta(milliseconds=40)).isoformat(),
                        }
                    ],
                }
                response = client.post(base_url, content=envelope("transaction", transaction))
                response.raise_for_status()
                log = {
                    "timestamp": (started + timedelta(seconds=5)).isoformat(),
                    "level": "error" if index == 1 else "info",
                    "body": f"{slug}: checkout step {index} completed",
                    "trace_id": transaction["contexts"]["trace"]["trace_id"],
                    "span_id": transaction["contexts"]["trace"]["span_id"],
                    "attributes": {"service": slug, "route": f"/{slug}/checkout/{index}"},
                }
                response = client.post(base_url, content=envelope("log", log))
                response.raise_for_status()
                check_in = {
                    "check_in_id": uuid4().hex,
                    "monitor_slug": f"{slug}-health",
                    "status": "error" if index == 1 else "ok",
                    "duration": 80 + index * 20,
                    "timestamp": started.isoformat(),
                }
                response = client.post(base_url, content=envelope("check_in", check_in))
                response.raise_for_status()
                session = {
                    "sid": uuid4().hex,
                    "did": f"device-{slug}",
                    "started": started.isoformat(),
                    "status": "ok",
                    "errors": index,
                    "duration": 1200 + index * 100,
                    "release": f"{slug}@1.0.0",
                    "environment": "demo",
                    "attrs": {"user": "demo"},
                }
                response = client.post(base_url, content=envelope("session", session))
                response.raise_for_status()
            print(f"{slug}: 3 transactions, 3 logs, 3 check-ins, 3 sessions")

        issues = client.get(
            "/api/0/organizations/demo/issues/",
            params={"query": "", "project": "web", "limit": 10},
            headers=headers,
        ).json()
        if issues:
            issue = issues[0]
            events = client.get(
                f"/api/0/organizations/demo/issues/{issue['id']}/events/",
                headers=headers,
            ).json()
            if events:
                report = {
                    "id": uuid4().hex,
                    "event_id": events[0]["eventID"],
                    "name": "Demo User",
                    "email": "user@example.com",
                    "comments": "Кнопка оплаты не сработала, повторил — прошло.",
                    "timestamp": datetime.now(UTC).isoformat(),
                }
                keys = client.get(
                    "/api/0/projects/demo/web/keys/",
                    headers=headers,
                ).json()
                key = next(item for item in keys if item["isActive"])
                response = client.post(
                    f"/api/{issues[0]['project']['id']}/envelope/?sentry_key={key['public']}",
                    content=envelope("user_report", report),
                )
                response.raise_for_status()
                print("web: user report")
        time.sleep(6)
        print("telemetry seeded")


if __name__ == "__main__":
    main()
