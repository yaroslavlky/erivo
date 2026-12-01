"""Активные uptime-мониторы: CRUD и HTTP-проверки."""

import time
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx

from erivo.api.errors import DomainError, not_found
from erivo.core.db import Database
from erivo.core.settings import Settings
from erivo.domains.alerts.network import UnsafeWebhookError, ensure_public_url
from erivo.domains.identity.entities import AuthenticatedUser
from erivo.domains.projects.access import ProjectAccess
from erivo.domains.telemetry.models import CheckIn, UptimeMonitor
from erivo.domains.telemetry.repository import TelemetryRepository
from erivo.domains.telemetry.schemas import UptimeMonitorIn, UptimeMonitorOut


class UptimeService:
    def __init__(
        self,
        database: Database,
        http: httpx.AsyncClient,
        settings: Settings,
    ) -> None:
        self._database = database
        self._http = http
        self._settings = settings

    async def list(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
    ) -> list[UptimeMonitorOut]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).uptime_monitors(project.id)
        return [UptimeMonitorOut.model_validate(row) for row in rows]

    async def create(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        body: UptimeMonitorIn,
    ) -> UptimeMonitorOut:
        await self._check_url(body.url)
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            monitor = UptimeMonitor(
                project_id=project.id,
                slug=body.slug,
                name=body.name,
                url=body.url,
                interval_seconds=max(30, body.interval_seconds),
                timeout_seconds=max(1, body.timeout_seconds),
                expected_status=body.expected_status,
                is_active=body.is_active,
            )
            await TelemetryRepository(session).create_monitor(monitor)
        return UptimeMonitorOut.model_validate(monitor)

    async def update(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        monitor_id: int,
        body: UptimeMonitorIn,
    ) -> UptimeMonitorOut:
        async with self._database.session() as session:
            await ProjectAccess(session).require(user, organization_ref, project_ref, write=True)
        await self._check_url(body.url)
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user, organization_ref, project_ref, write=True
            )
            values = body.model_dump(exclude={"slug"})
            values["interval_seconds"] = max(30, body.interval_seconds)
            values["timeout_seconds"] = max(1, body.timeout_seconds)
            monitor = await TelemetryRepository(session).update_monitor(
                project.id, monitor_id, body.slug, values
            )
            if monitor is None:
                raise not_found()
        return UptimeMonitorOut.model_validate(monitor)

    async def delete(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        monitor_id: int,
    ) -> None:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            await TelemetryRepository(session).delete_monitor(project.id, monitor_id)

    async def check_due(self) -> None:
        now = datetime.now(UTC)
        async with self._database.session() as session:
            monitors = await TelemetryRepository(session).uptime_monitors()
        for monitor in monitors:
            if monitor.last_checked_at is not None:
                last_checked = monitor.last_checked_at
                if last_checked.tzinfo is None:
                    last_checked = last_checked.replace(tzinfo=UTC)
                next_check = last_checked + timedelta(seconds=monitor.interval_seconds)
                if next_check > now:
                    continue
            await self._check(monitor, now)

    async def _check(self, monitor: UptimeMonitor, now: datetime) -> None:
        started = time.perf_counter()
        status = "error"
        error = None
        try:
            await self._check_url(monitor.url)
            response = await self._http.get(
                monitor.url,
                timeout=monitor.timeout_seconds,
                follow_redirects=False,
            )
            if response.status_code == monitor.expected_status:
                status = "ok"
        except Exception as exc:
            error = type(exc).__name__
        duration = int((time.perf_counter() - started) * 1000)
        async with self._database.transaction() as session:
            check = CheckIn(
                id=uuid4(),
                project_id=monitor.project_id,
                monitor_slug=monitor.slug,
                status=status,
                duration_ms=duration,
                timestamp=now,
                payload={"url": monitor.url, "error": error},
                received_at=now,
            )
            await TelemetryRepository(session).record_monitor_check(monitor, check)

    async def _check_url(self, url: str) -> None:
        try:
            await ensure_public_url(
                url,
                allow_private=self._settings.ALLOW_PRIVATE_WEBHOOKS,
            )
        except UnsafeWebhookError as exc:
            raise DomainError(400, "unsafe_url", str(exc)) from exc
