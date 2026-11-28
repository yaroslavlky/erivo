"""Наполнить стенд большим количеством организаций, проектов, ошибок и правил."""

import argparse
import random
import time
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import orjson

SEED = 42
PASSWORD = "demo-password"
DEMO_EMAIL = "demo@errata.local"
TEAMMATE_EMAIL = "teammate@errata.local"

REPOSITORIES = {
    "web": ("github", "https://github.com/getsentry/sentry-javascript", "master"),
    "api": ("github", "https://github.com/getsentry/sentry-python", "master"),
}

PROJECTS = {
    "demo": [
        ("web", "Web Frontend", "javascript", ["web@1.3.0", "web@1.4.0", "web@1.5.0"]),
        ("api", "Public API", "python", ["api@2.3.1", "api@2.4.0"]),
        ("mobile", "Mobile App", "javascript", ["mobile@3.1.0", "mobile@3.2.0"]),
        ("payments", "Payments", "python", ["payments@1.8.0", "payments@1.9.0"]),
        ("search", "Search", "go", ["search@0.9.0", "search@1.0.0"]),
        ("worker", "Background Worker", "python", ["worker@4.0.2"]),
        ("admin", "Admin Panel", "javascript", ["admin@2.0.0"]),
        ("docs", "Docs Site", "node", ["docs@1.1.0"]),
    ],
    "acme": [
        ("storefront", "Storefront", "javascript", ["storefront@5.2.0"]),
        ("billing", "Billing", "java", ["billing@2.7.0"]),
        ("infra", "Infrastructure", "go", ["infra@2026.11.1"]),
    ],
    "globex": [
        ("portal", "Customer Portal", "python", ["portal@0.6.0"]),
    ],
}

ORGS = {
    "demo": "Demo",
    "acme": "Acme Corp",
    "globex": "Globex",
    "empty": "Empty Workspace",
}

USERS = [
    ("u-1001", "anna@example.com"),
    ("u-1002", "maksim@example.com"),
    ("u-1003", "olga@example.com"),
    ("u-1004", "ivan@example.com"),
    ("u-1005", "guest@example.com"),
]

REGIONS = ["eu-west", "eu-central", "us-east", "ap-south"]
BROWSERS = ["Chrome 131", "Firefox 134", "Safari 18.2", "Edge 131"]
SYSTEMS = ["Windows 11", "macOS 15", "Ubuntu 24.04", "iOS 18.2", "Android 15"]
FEATURES = [
    "checkout",
    "auth",
    "catalog",
    "search",
    "profile",
    "billing",
    "uploads",
    "notifications",
]

PLATFORM_FRAMES = {
    "javascript": (
        "src/cache.js",
        "acquireCache",
        "node_modules/react/cjs/react.production.min.js",
        "dispatch",
        "js",
    ),
    "node": (
        "src/cache.ts",
        "acquireCache",
        "node_modules/express/lib/router/index.js",
        "handle",
        "ts",
    ),
    "python": (
        "app/cache.py",
        "acquire_cache",
        "vendor/requests/sessions.py",
        "send",
        "py",
    ),
    "go": (
        "internal/cache/cache.go",
        "AcquireCache",
        "vendor/google.golang.org/grpc/clientconn.go",
        "connect",
        "go",
    ),
    "java": (
        "src/main/java/com/acme/CacheClient.java",
        "acquireCache",
        "org/springframework/web/servlet/DispatcherServlet.java",
        "doDispatch",
        "java",
    ),
}

EXCEPTIONS = [
    (
        "TypeError",
        "Cannot read properties of undefined (reading 'total')",
        "cart.js",
        "checkoutTotal",
        "error",
    ),
    (
        "TypeError",
        "Cannot read properties of null (reading 'id')",
        "session.js",
        "readSession",
        "error",
    ),
    ("ValueError", "invalid literal for int() with base 10", "pricing.py", "parse_amount", "error"),
    ("KeyError", "missing required configuration key", "settings.py", "load_config", "error"),
    (
        "TimeoutError",
        "upstream service did not respond in time",
        "client.py",
        "call_upstream",
        "error",
    ),
    ("ConnectionError", "connection reset by peer", "gateway.py", "forward_request", "fatal"),
    (
        "PermissionError",
        "access denied for requested resource",
        "acl.py",
        "check_permission",
        "warning",
    ),
    ("IndexError", "list index out of range", "batch.py", "pick_item", "error"),
    ("RuntimeError", "unexpected state transition", "state.py", "advance", "error"),
    ("ZeroDivisionError", "division by zero", "metrics.py", "average", "error"),
    ("JSONDecodeError", "expecting value: line 1 column 1", "webhook.py", "parse_body", "error"),
    (
        "DatabaseError",
        "deadlock detected while updating order",
        "orders.py",
        "update_order",
        "fatal",
    ),
    ("ValidationError", "field 'email' is not a valid address", "forms.py", "validate", "warning"),
    ("CacheError", "cache backend returned stale lock", "cache.py", "acquire", "warning"),
    (
        "TypeError",
        "unsupported operand type(s) for +: 'NoneType' and 'int'",
        "report.js",
        "buildReport",
        "error",
    ),
    ("RangeError", "maximum call stack size exceeded", "tree.js", "walk", "fatal"),
    ("HTTPError", "502 Bad Gateway from edge", "proxy.py", "relay", "error"),
    (
        "AssertionError",
        "invariant violated in price calculation",
        "pricing.py",
        "assert_total",
        "fatal",
    ),
    ("OSError", "no space left on device", "storage.py", "write_chunk", "fatal"),
    ("LookupError", "unknown locale requested", "i18n.py", "translate", "warning"),
]

MESSAGES = [
    ("Warning", "Slow query detected: checkout.list", "warning", "database.slow"),
    ("Warning", "Deprecated API version used by client", "warning", "api.deprecated"),
    ("Info", "Background export finished with warnings", "info", "worker.export"),
    ("Warning", "Retry budget exhausted for notification", "warning", "notify.retry"),
    ("Error", "Payment provider returned an unknown status", "error", "payments.provider"),
    ("Error", "Feature flag evaluation failed", "error", "flags.evaluate"),
]


def api(client: httpx.Client, method: str, path: str, token: str | None = None, **kwargs: object):
    headers = kwargs.pop("headers", None) or {}
    if token:
        headers = {**headers, "Authorization": f"Bearer {token}"}
    response = client.request(method, path, headers=headers, **kwargs)
    if response.status_code >= 400:
        raise RuntimeError(f"{method} {path} -> {response.status_code}: {response.text[:300]}")
    return response


def login(client: httpx.Client, base: str, email: str) -> tuple[str, int]:
    register = client.post(
        f"{base}/api/0/auth/register/",
        json={"email": email, "password": PASSWORD},
    )
    if register.status_code not in (201, 409):
        register.raise_for_status()
    response = api(
        client, "POST", f"{base}/api/0/auth/login/", json={"email": email, "password": PASSWORD}
    )
    token = response.json()["token"]
    me = api(client, "GET", f"{base}/api/0/auth/me/", token).json()
    return token, me["id"]


def ensure_org(client: httpx.Client, base: str, token: str, slug: str) -> None:
    response = client.post(
        f"{base}/api/0/organizations/",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": ORGS[slug], "slug": slug},
    )
    if response.status_code not in (201, 409):
        response.raise_for_status()


def ensure_project(
    client: httpx.Client,
    base: str,
    token: str,
    org: str,
    slug: str,
    name: str,
    platform: str,
) -> dict[str, object]:
    response = client.post(
        f"{base}/api/0/organizations/{org}/projects/",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": name, "slug": slug, "platform": platform},
    )
    if response.status_code == 201:
        return response.json()
    if response.status_code != 409:
        response.raise_for_status()
    projects = api(client, "GET", f"{base}/api/0/organizations/{org}/projects/", token).json()
    for project in projects:
        if project["slug"] == slug:
            return project
    raise RuntimeError(f"project {org}/{slug} not found")


def project_key(
    client: httpx.Client, base: str, token: str, org: str, slug: str
) -> tuple[int, str]:
    project = api(client, "GET", f"{base}/api/0/projects/{org}/{slug}/", token).json()
    keys = api(client, "GET", f"{base}/api/0/projects/{org}/{slug}/keys/", token).json()
    key = next((item for item in keys if item["isActive"]), None)
    if key is None:
        raise RuntimeError(f"no active key for {org}/{slug}")
    return int(project["id"]), str(key["public"])


def issue_events(
    project_slug: str,
    platform: str,
    releases: list[str],
    index: int,
    rng: random.Random,
) -> list[dict[str, object]]:
    features = [rng.choice(FEATURES) for _ in range(rng.randint(1, 2))]
    base_days = rng.randint(0, 18)
    base_minutes = rng.randint(0, 23 * 60)
    message_mode = index % 5 == 4
    message_template = rng.choice(MESSAGES) if message_mode else None
    exception_template = rng.choice(EXCEPTIONS) if not message_mode else None
    events: list[dict[str, object]] = []

    for offset in range(rng.randint(1, 6)):
        event_id = uuid4().hex
        timestamp = datetime.now(UTC) - timedelta(
            days=base_days,
            minutes=base_minutes + offset * rng.randint(4, 95),
        )
        user_id, user_email = rng.choice(USERS)
        browser = rng.choice(BROWSERS)
        system = rng.choice(SYSTEMS)
        region = rng.choice(REGIONS)
        release = rng.choice(releases)
        environment = rng.choice(["production", "production", "staging", "demo"])
        tags = {
            "region": region,
            "browser": browser,
            "os": system,
            "release": release,
            "tenant": rng.choice(["acme", "demo", "northwind", "initech"]),
            "feature": features[0],
        }
        event: dict[str, object] = {
            "event_id": event_id,
            "timestamp": timestamp.isoformat(),
            "platform": platform,
            "level": "error",
            "release": release,
            "environment": environment,
            "transaction": f"{rng.choice(['GET', 'POST'])} /{features[0]}",
            "tags": tags,
            "user": {"id": user_id, "email": user_email},
            "contexts": {
                "browser": {"name": browser},
                "os": {"name": system},
                "device": {"family": rng.choice(["desktop", "mobile", "tablet"])},
            },
            "request": {
                "url": f"https://{project_slug}.example.com/{features[0]}",
                "method": rng.choice(["GET", "POST", "PUT"]),
            },
            "sdk": {"name": f"errata-seed-{platform}", "version": "3.0.1"},
            "dist": rng.choice(["", "", "canary"]),
            "breadcrumbs": {
                "values": [
                    {
                        "timestamp": (timestamp - timedelta(minutes=6)).isoformat(),
                        "category": "navigation",
                        "level": "info",
                        "message": f"open /{features[0]}",
                        "data": {"from": "/home", "to": f"/{features[0]}"},
                    },
                    {
                        "timestamp": (timestamp - timedelta(minutes=5)).isoformat(),
                        "category": "query",
                        "level": "info",
                        "message": "SELECT * FROM cart WHERE user_id = ?",
                        "data": {"db": "postgres", "duration_ms": rng.randint(2, 80)},
                    },
                    {
                        "timestamp": (timestamp - timedelta(minutes=4)).isoformat(),
                        "category": "http",
                        "level": "info",
                        "message": f"GET https://api.example.com/{features[0]} -> 200",
                        "data": {"status_code": 200, "method": "GET"},
                    },
                    {
                        "timestamp": (timestamp - timedelta(minutes=2)).isoformat(),
                        "category": "log",
                        "level": "warning",
                        "message": f"retry budget low for {features[0]}",
                        "data": {"attempt": rng.randint(1, 4), "feature": features[0]},
                    },
                    {
                        "timestamp": (timestamp - timedelta(seconds=30)).isoformat(),
                        "category": "console",
                        "level": "debug",
                        "message": f"checkout payload: {{'feature': '{features[0]}'}}",
                    },
                ]
            },
        }

        if message_mode and message_template is not None:
            _title, message, level, logger = message_template
            event.update(
                {
                    "level": level,
                    "message": f"{message} [{project_slug}-{index}]",
                    "logentry": {
                        "message": f"{message} [{project_slug}-{index}]",
                        "formatted": f"{message} [{project_slug}-{index}]",
                    },
                    "logger": logger,
                }
            )
        elif exception_template is not None:
            exc_type, value, _filename, _function, level = exception_template
            filename, function, vendor_file, vendor_function, extension = PLATFORM_FRAMES.get(
                platform,
                PLATFORM_FRAMES["python"],
            )
            suffix = f"_{index}" if extension == "py" else str(index)
            function = f"{function}{suffix}"
            context = (
                f"const result = {function}(payload)"
                if extension in ("js", "ts")
                else f"result = {function}(payload)"
            )
            line = rng.randint(20, 480)
            if extension in ("js", "ts"):
                pre_context = [
                    f"// {project_slug}: preparing request",
                    f"const payload = loadPayload({index});",
                    "try {",
                ]
                post_context = [
                    "} catch (error) {",
                    "  capture(error, payload);",
                    "  throw error;",
                ]
            else:
                pre_context = [
                    f"# {project_slug}: preparing request",
                    f"payload = load_payload({index})",
                    "try:",
                ]
                post_context = [
                    "except Exception as error:",
                    "    capture(error, payload)",
                    "    raise",
                ]
            frames = [
                {
                    "filename": vendor_file,
                    "function": vendor_function,
                    "lineno": rng.randint(10, 300),
                    "in_app": False,
                },
                {
                    "filename": filename,
                    "function": function,
                    "lineno": line,
                    "colno": 13,
                    "in_app": True,
                    "pre_context": pre_context,
                    "context_line": context,
                    "post_context": post_context,
                    "vars": {
                        "payload": {"request_id": event_id, "index": index},
                        "index": index,
                        "user_email": user_email,
                        "password": "hunter2-demo",
                        "token": "demo-secret-token",
                        "cache_key": f"cache:{project_slug}:{index}",
                    },
                },
            ]
            event.update(
                {
                    "level": level,
                    "message": f"{exc_type}: {value}",
                    "transaction": f"{rng.choice(['GET', 'POST'])} /{features[0]}",
                    "logger": f"{project_slug}.{features[0]}",
                    "exception": {
                        "values": [
                            {
                                "type": exc_type,
                                "value": f"{value} [{project_slug}-{index}]",
                                "stacktrace": {"frames": frames},
                            }
                        ]
                    },
                }
            )
            if index % 7 == 0:
                event["fingerprint"] = [project_slug, str(index)]

        events.append(event)
    return events


def send_event(
    client: httpx.Client, base: str, project_id: int, key: str, event: dict[str, object]
) -> None:
    payload = orjson.dumps(event)
    envelope = (
        orjson.dumps({"event_id": event["event_id"]})
        + b"\n"
        + orjson.dumps({"type": "event", "length": len(payload)})
        + b"\n"
        + payload
    )
    response = client.post(f"{base}/api/{project_id}/envelope/?sentry_key={key}", content=envelope)
    if response.status_code != 200:
        raise RuntimeError(f"ingest -> {response.status_code}: {response.text[:200]}")


def create_rules(client: httpx.Client, base: str, token: str, org: str, project: str) -> None:
    webhook = "http://127.0.0.1:8000/demo/webhook"
    rules = [
        {
            "name": "Новая ошибка",
            "kind": "new_issue",
            "filters": {"level": "error"},
            "actions": [{"type": "webhook", "url": webhook}],
            "cooldown": 600,
            "threshold": 10,
            "window_minutes": 5,
            "is_active": True,
        },
        {
            "name": "Возврат ошибки",
            "kind": "regression",
            "filters": {},
            "actions": [{"type": "webhook", "url": webhook}],
            "cooldown": 900,
            "threshold": 10,
            "window_minutes": 5,
            "is_active": True,
        },
        {
            "name": "Всплеск ошибок",
            "kind": "event_frequency",
            "filters": {"level": "error"},
            "actions": [{"type": "webhook", "url": webhook}],
            "cooldown": 1800,
            "threshold": 5,
            "window_minutes": 5,
            "is_active": True,
        },
    ]
    for rule in rules:
        client.post(
            f"{base}/api/0/projects/{org}/{project}/rules/",
            headers={"Authorization": f"Bearer {token}"},
            json=rule,
        )


def update_statuses(
    client: httpx.Client,
    base: str,
    token: str,
    org: str,
    assignee: str | None,
) -> None:
    issues = api(
        client,
        "GET",
        f"{base}/api/0/organizations/{org}/issues/?query=&limit=100",
        token,
    ).json()
    for index, issue in enumerate(issues):
        body: dict[str, object] = {}
        if index < 6:
            body["status"] = "resolved"
        elif index < 9:
            body["status"] = "ignored"
        if assignee and index < 4 and issue["status"] == "unresolved":
            body["assignedTo"] = f"user:{assignee}"
        if body:
            client.put(
                f"{base}/api/0/organizations/{org}/issues/{issue['id']}/",
                headers={"Authorization": f"Bearer {token}"},
                json=body,
            )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8010")
    args = parser.parse_args()
    base = args.url.rstrip("/")
    rng = random.Random(SEED)

    with httpx.Client(timeout=30) as client:
        token, owner_id = login(client, base, DEMO_EMAIL)
        for org in ORGS:
            ensure_org(client, base, token, org)

        for org, projects in PROJECTS.items():
            for slug, name, platform, _releases in projects:
                project = ensure_project(client, base, token, org, slug, name, platform)
                repository = REPOSITORIES.get(slug)
                if repository and org == "demo":
                    provider, url, branch = repository
                    settings = dict(project.get("settings") or {})
                    settings["repository"] = {
                        "provider": provider,
                        "url": url,
                        "branch": branch,
                    }
                    api(
                        client,
                        "PUT",
                        f"{base}/api/0/projects/{org}/{slug}/",
                        token,
                        json={"settings": settings},
                    )

        sent = 0
        for org, projects in PROJECTS.items():
            for slug, _name, platform, releases in projects:
                project_id, key = project_key(client, base, token, org, slug)
                count = 18 if org == "demo" else 10
                for index in range(count):
                    for event in issue_events(slug, platform, releases, index, rng):
                        send_event(client, base, project_id, key, event)
                        sent += 1
                print(f"seeded {org}/{slug}: {count} issues")

        print(f"sent events: {sent}")
        time.sleep(14)

        for org in ["demo", "acme", "globex"]:
            releases = api(
                client, "GET", f"{base}/api/0/organizations/{org}/releases/", token
            ).json()
            for release in releases[:6]:
                version = release["version"].split("/")[-1]
                client.put(
                    f"{base}/api/0/organizations/{org}/releases/{version}/",
                    headers={"Authorization": f"Bearer {token}"},
                    json={"ref": "master"},
                )
            update_statuses(client, base, token, org, None)

        teammate_token, teammate_id = login(client, base, TEAMMATE_EMAIL)
        invitation = api(
            client,
            "POST",
            f"{base}/api/0/organizations/demo/members/",
            token,
            json={"email": TEAMMATE_EMAIL, "role": "manager"},
        ).json()
        client.post(
            f"{base}/api/0/invitations/accept/",
            headers={"Authorization": f"Bearer {teammate_token}"},
            json={"token": invitation["token"]},
        )
        update_statuses(client, base, token, "demo", str(teammate_id))

        for org, projects in PROJECTS.items():
            for slug, _name, _platform, _releases in projects:
                create_rules(client, base, token, org, slug)

        final: dict[str, dict[str, int]] = defaultdict(dict)
        for org in ["demo", "acme", "globex"]:
            issues = api(
                client,
                "GET",
                f"{base}/api/0/organizations/{org}/issues/?query=&limit=100",
                token,
            ).json()
            final[org]["issues"] = len(issues)
            final[org]["events"] = sum(int(issue["count"]) for issue in issues)
        print(orjson.dumps(final, option=orjson.OPT_INDENT_2).decode())
        print(f"owner={owner_id} teammate={teammate_id}")


if __name__ == "__main__":
    main()
