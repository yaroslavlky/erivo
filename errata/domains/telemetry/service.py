"""Сервис чтения телеметрии."""

from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from errata.api.errors import not_found
from errata.core.db import Database
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.issues.access import IssueAccess
from errata.domains.organizations.access import OrganizationAccess
from errata.domains.projects.access import ProjectAccess
from errata.domains.telemetry.models import (
    CheckIn,
    LogRecord,
    Transaction,
    UserReport,
)
from errata.domains.telemetry.repository import TelemetryRepository
from errata.domains.telemetry.schemas import (
    MetricPointOut,
    MetricSummaryItemOut,
    ProfileOut,
    ProfileSummaryOut,
    ReplayDetailOut,
    ReplaySegmentOut,
    ReplaySummaryOut,
)


class TelemetryService:
    def __init__(self, database: Database) -> None:
        self._database = database

    async def transactions(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        limit: int = 100,
    ) -> list[Transaction]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await TelemetryRepository(session).transactions(project.id, limit)

    async def transaction(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        transaction_id: UUID,
    ) -> Transaction | None:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await TelemetryRepository(session).transaction(project.id, transaction_id)

    async def trace(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        trace_id: UUID,
    ) -> dict[str, object]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).trace(project.id, trace_id)
        if not rows:
            raise not_found()
        starts = [row.started_at for row in rows]
        ends = [row.started_at + timedelta(milliseconds=row.duration_ms or 0) for row in rows]
        return {
            "trace_id": trace_id,
            "transaction_count": len(rows),
            "total_duration_ms": int((max(ends) - min(starts)).total_seconds() * 1000),
            "transactions": rows,
        }

    async def transaction_summary(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        period: str = "24h",
        release: str | None = None,
        environment: str | None = None,
    ) -> dict[str, object]:
        since = datetime.now(UTC) - timedelta(seconds=_period_seconds(period))
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).transaction_summary(
                project.id,
                since,
                release,
                environment,
            )
        durations = [duration for _, duration, _ in rows if duration is not None]
        errors = sum(1 for _, _, status in rows if status and status != "ok")
        by_name: dict[str, list[tuple[int | None, str | None]]] = {}
        for name, duration, status in rows:
            by_name.setdefault(name, []).append((duration, status))
        grouped: list[dict[str, Any]] = [
            {
                "name": name,
                "count": len(items),
                "p50_ms": _percentile([value for value, _ in items if value is not None], 0.5),
                "p95_ms": _percentile([value for value, _ in items if value is not None], 0.95),
                "p99_ms": _percentile([value for value, _ in items if value is not None], 0.99),
                "error_rate": sum(1 for _, status in items if status and status != "ok")
                / len(items),
            }
            for name, items in by_name.items()
        ]
        grouped.sort(key=lambda item: int(item["count"]), reverse=True)
        return {
            "count": len(rows),
            "p50_ms": _percentile(durations, 0.5),
            "p95_ms": _percentile(durations, 0.95),
            "p99_ms": _percentile(durations, 0.99),
            "error_rate": errors / len(rows) if rows else 0.0,
            "by_name": grouped[:50],
        }

    async def replays(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        limit: int = 50,
    ) -> list[ReplaySummaryOut]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).replays(project.id, limit)
        return [
            ReplaySummaryOut(
                replay_id=replay_id,
                first_seen=first,
                last_seen=last,
                segment_count=count,
            )
            for replay_id, first, last, count in rows
        ]

    async def replay(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        replay_id: UUID,
    ) -> ReplayDetailOut:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).replay_segments(project.id, replay_id)
        if not rows:
            raise not_found()
        return ReplayDetailOut(
            replay_id=replay_id,
            segments=[
                ReplaySegmentOut(
                    kind=row.kind,
                    segment_id=row.segment_id,
                    timestamp=row.timestamp,
                    payload=row.payload,
                )
                for row in rows
            ],
        )

    async def profiles(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        limit: int = 50,
    ) -> list[ProfileSummaryOut]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).profiles(project.id, limit)
        return [ProfileSummaryOut.model_validate(row) for row in rows]

    async def profile(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        profile_id: UUID,
    ) -> ProfileOut:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            row = await TelemetryRepository(session).profile(project.id, profile_id)
        if row is None:
            raise not_found()
        return ProfileOut.model_validate(row)

    async def metrics(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        period: str = "24h",
        name: str | None = None,
        limit: int = 500,
    ) -> list[MetricPointOut]:
        since = datetime.now(UTC) - timedelta(seconds=_period_seconds(period))
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).metrics(project.id, since, name, limit)
        return [MetricPointOut.model_validate(row) for row in rows]

    async def metric_summary(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        period: str = "24h",
    ) -> list[MetricSummaryItemOut]:
        since = datetime.now(UTC) - timedelta(seconds=_period_seconds(period))
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await TelemetryRepository(session).metric_points(project.id, since)
        grouped: dict[tuple[str, str, str | None], list[float]] = {}
        for row in rows:
            grouped.setdefault((row.name, row.metric_type, row.unit), []).append(row.value)
        result = [
            MetricSummaryItemOut(
                name=name,
                type=metric_type,
                unit=unit,
                count=len(values),
                sum=sum(values),
                avg=sum(values) / len(values),
                min=min(values),
                max=max(values),
                p50=_percentile_float(values, 0.5),
                p95=_percentile_float(values, 0.95),
            )
            for (name, metric_type, unit), values in grouped.items()
        ]
        result.sort(key=lambda item: item.count, reverse=True)
        return result

    async def logs(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str | None,
        level: str | None,
        limit: int = 100,
        query: str | None = None,
        period: str | None = None,
    ) -> list[LogRecord]:
        since = datetime.now(UTC) - timedelta(seconds=_period_seconds(period)) if period else None
        async with self._database.session() as session:
            repository = TelemetryRepository(session)
            if project_ref:
                project = await ProjectAccess(session).require(
                    user,
                    organization_ref,
                    project_ref,
                )
                return await repository.logs(project.id, limit, level, query, since)
            organization = await OrganizationAccess(session).require(
                user,
                organization_ref,
            )
            return await repository.logs_for_organization(
                organization.organization.id,
                limit,
                level,
                query,
                since,
            )

    async def check_ins(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        monitor_slug: str | None,
        limit: int = 100,
    ) -> list[CheckIn]:
        async with self._database.session() as session:
            organization = await OrganizationAccess(session).require(
                user,
                organization_ref,
            )
            return await TelemetryRepository(session).check_ins(
                organization.organization.id,
                limit,
                monitor_slug,
            )

    async def user_reports(
        self,
        user: AuthenticatedUser,
        issue_id: int,
        organization_ref: str | None,
        limit: int = 100,
    ) -> list[UserReport]:
        async with self._database.session() as session:
            await IssueAccess(session).require(user, issue_id, organization_ref)
            return await TelemetryRepository(session).user_reports_for_issue(
                issue_id,
                limit,
            )


def _percentile(values: list[int], ratio: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    index = int((len(ordered) - 1) * ratio + 0.5)
    return ordered[min(len(ordered) - 1, index)]


def _period_seconds(value: str) -> int:
    try:
        number = int(value[:-1])
        unit = value[-1]
        seconds = number * {"h": 3600, "d": 86400, "m": 60, "w": 604800}[unit]
        if not 0 < seconds <= 366 * 86400:
            raise ValueError
    except (ValueError, KeyError):
        from errata.api.errors import DomainError

        raise DomainError(400, "invalid_period", "Invalid period") from None
    return seconds


def _percentile_float(values: list[float], ratio: float) -> float:
    ordered = sorted(values)
    index = int((len(ordered) - 1) * ratio + 0.5)
    return ordered[min(len(ordered) - 1, index)]
