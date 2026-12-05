from datetime import UTC, datetime, timedelta

from httpx import ASGITransport, AsyncClient

from erivo.core.db import Database
from erivo.core.settings import Settings
from erivo.domains.identity.service import IdentityService
from erivo.domains.outcomes.models import Outcome
from erivo.runners.api import create_app


async def test_dashboard_ingestion_respects_scope_and_period(tmp_path):
    app = create_app(
        Settings(
            DATABASE_URL=f"sqlite+aiosqlite:///{tmp_path / 'erivo.db'}",
            VALKEY_URL="",
            SERVER_ROLE="api",
            FILE_STORAGE_PATH=str(tmp_path),
        )
    )
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    async with app.router.lifespan_context(app):
        database = await app.state.container.get(Database)
        await database.create_schema()
        identity = await app.state.container.get(IdentityService)
        await identity.create_user("test@example.com", "secure-password", is_superuser=True)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post(
                "/api/0/auth/login/",
                json={"email": "test@example.com", "password": "secure-password"},
            )
            client.headers["Authorization"] = "Bearer " + login.json()["token"]
            for slug in ("demo", "other"):
                organization = await client.post(
                    "/api/0/organizations/", json={"name": slug, "slug": slug}
                )
                assert organization.status_code == 201, organization.text
            projects = {}
            for org, slug in (("demo", "app"), ("demo", "worker"), ("other", "app")):
                project = await client.post(
                    f"/api/0/organizations/{org}/projects/", json={"name": slug, "slug": slug}
                )
                assert project.status_code == 201, project.text
                projects[org, slug] = project.json()["id"]

            async with database.transaction() as session:
                for org, slug, hours, outcome, count in (
                    ("demo", "app", 3, "accepted", 7),
                    ("demo", "app", 1, "dropped", 2),
                    ("demo", "worker", 1, "accepted", 11),
                    ("demo", "app", 48, "accepted", 13),
                    ("other", "app", 1, "accepted", 100),
                ):
                    session.add(
                        Outcome(
                            project_id=projects[org, slug],
                            bucket=now - timedelta(hours=hours),
                            category="error",
                            outcome=outcome,
                            reason="",
                            count=count,
                        )
                    )

            dashboard = "/api/0/organizations/demo/dashboard/"
            plain = await client.get(dashboard)
            assert plain.status_code == 200, plain.text
            assert plain.json()["ingestion"] is None
            assert plain.json()["outcomes"] == [
                {"outcome": "accepted", "count": 18},
                {"outcome": "dropped", "count": 2},
            ]

            response = await client.get(
                dashboard, params={"project": "app", "include_ingestion": "true"}
            )
            assert response.status_code == 200, response.text
            summary = response.json()
            assert summary["outcomes"] == [
                {"outcome": "accepted", "count": 7},
                {"outcome": "dropped", "count": 2},
            ]
            series = summary["ingestion"]
            assert series["interval_seconds"] == 3600
            points = {datetime.fromisoformat(point["bucket"]): point for point in series["points"]}
            assert sum(point["count"] for point in points.values()) == 9
            assert sum(point["accepted"] for point in points.values()) == 7
            assert points[now - timedelta(hours=2)]["count"] == 0

            response = await client.get(
                dashboard, params={"project": "app", "period": "7d", "include_ingestion": "true"}
            )
            assert response.status_code == 200, response.text
            series = response.json()["ingestion"]
            assert series["interval_seconds"] == 86400
            assert sum(point["count"] for point in series["points"]) == 22
