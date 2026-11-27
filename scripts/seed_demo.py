"""Создать демо-проект и отправить в него события через Sentry SDK."""

import argparse
import time

import httpx
import sentry_sdk

DEMO = {
    "email": "demo@errata.local",
    "password": "demo-password",
    "org": "demo",
    "project": "demo-app",
    "release": "demo@1.0.0",
    "environment": "demo",
}


def ensure_login(client: httpx.Client, base_url: str) -> str:
    register = client.post(
        f"{base_url}/api/0/auth/register/",
        json={"email": DEMO["email"], "password": DEMO["password"]},
    )
    if register.status_code not in (201, 409):
        register.raise_for_status()
    response = client.post(
        f"{base_url}/api/0/auth/login/",
        json={"email": DEMO["email"], "password": DEMO["password"]},
    )
    response.raise_for_status()
    return response.json()["token"]


def ensure_organization(client: httpx.Client, base_url: str, headers: dict[str, str]) -> None:
    response = client.post(
        f"{base_url}/api/0/organizations/",
        json={"name": "Demo", "slug": DEMO["org"]},
        headers=headers,
    )
    if response.status_code not in (201, 409):
        response.raise_for_status()


def ensure_project(
    client: httpx.Client,
    base_url: str,
    headers: dict[str, str],
) -> dict[str, object]:
    response = client.post(
        f"{base_url}/api/0/organizations/{DEMO['org']}/projects/",
        json={"name": "Demo App", "slug": DEMO["project"]},
        headers=headers,
    )
    if response.status_code == 201:
        return response.json()
    if response.status_code != 409:
        response.raise_for_status()

    projects = client.get(
        f"{base_url}/api/0/organizations/{DEMO['org']}/projects/",
        headers=headers,
    )
    projects.raise_for_status()
    for project in projects.json():
        if project["slug"] == DEMO["project"]:
            return project
    raise RuntimeError("demo project was not found")


def project_key(
    client: httpx.Client,
    base_url: str,
    headers: dict[str, str],
) -> str:
    response = client.get(
        f"{base_url}/api/0/projects/{DEMO['org']}/{DEMO['project']}/keys/",
        headers=headers,
    )
    response.raise_for_status()
    for key in response.json():
        if key["isActive"]:
            return key["dsn"]["public"]
    raise RuntimeError("demo project has no active key")


def seed_events(dsn: str) -> None:
    sentry_sdk.init(
        dsn=dsn,
        release=DEMO["release"],
        environment=DEMO["environment"],
    )
    sentry_sdk.set_user({"id": "demo-user", "email": DEMO["email"]})
    sentry_sdk.set_tag("demo", "true")

    for index in range(3):
        sentry_sdk.set_tag("attempt", str(index))
        try:
            raise ZeroDivisionError("demo zero division")
        except ZeroDivisionError:
            sentry_sdk.capture_exception()

    for index in range(2):
        sentry_sdk.set_tag("attempt", str(index))
        sentry_sdk.capture_exception(
            TypeError("Cannot read properties of undefined (reading 'total')")
        )

    sentry_sdk.capture_message(
        "Demo warning: cart total is negative",
        level="warning",
    )
    sentry_sdk.flush(timeout=10)


def print_summary(client: httpx.Client, base_url: str, headers: dict[str, str]) -> None:
    response = client.get(
        f"{base_url}/api/0/organizations/{DEMO['org']}/issues/",
        params={"query": ""},
        headers=headers,
    )
    response.raise_for_status()
    for issue in response.json():
        print(f"{issue['shortId']}\tcount={issue['count']}\t{issue['title']}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8010")
    args = parser.parse_args()

    with httpx.Client(timeout=30) as client:
        token = ensure_login(client, args.url)
        headers = {"Authorization": f"Bearer {token}"}
        ensure_organization(client, args.url, headers)
        project = ensure_project(client, args.url, headers)
        dsn = project_key(client, args.url, headers)
        print(f"project={project['id']} dsn={dsn}")
        seed_events(dsn)
        time.sleep(4)
        print_summary(client, args.url, headers)


if __name__ == "__main__":
    main()
