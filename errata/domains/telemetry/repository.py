"""Запросы и пакетная запись телеметрии."""

from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import func, inspect, select
from sqlalchemy.ext.asyncio import AsyncSession

from errata.core.sql import insert_for
from errata.domains.events.models import Event
from errata.domains.telemetry.ingest import TelemetryRecord
from errata.domains.telemetry.models import (
    CheckIn,
    LogRecord,
    MetricPoint,
    ProfileRecord,
    ReplaySegment,
    Transaction,
    UserReport,
)


class TelemetryRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def save(self, records: list[TelemetryRecord]) -> None:
        grouped: dict[type[TelemetryRecord], list[TelemetryRecord]] = {}
        for record in records:
            grouped.setdefault(type(record), []).append(record)
        for model, items in grouped.items():
            rows = [_values(item) for item in items]
            statement = insert_for(self._session, model).values(rows).on_conflict_do_nothing()
            await self._session.execute(statement)

    async def save_metrics(self, rows: list[MetricPoint]) -> None:
        if not rows:
            return
        values = [
            {
                "project_id": row.project_id,
                "timestamp": row.timestamp,
                "metric_type": row.metric_type,
                "name": row.name,
                "value": row.value,
                "unit": row.unit,
                "trace_id": row.trace_id,
                "span_id": row.span_id,
                "attributes": row.attributes,
                "received_at": row.received_at,
            }
            for row in rows
        ]
        await self._session.execute(insert_for(self._session, MetricPoint).values(values))

    async def metric_points(
        self,
        project_id: int,
        since: datetime,
        limit: int = 20000,
    ) -> list[MetricPoint]:
        statement = (
            select(MetricPoint)
            .where(MetricPoint.project_id == project_id, MetricPoint.timestamp >= since)
            .order_by(MetricPoint.timestamp.desc())
            .limit(limit)
        )
        return list((await self._session.scalars(statement)).all())

    async def metrics(
        self,
        project_id: int,
        since: datetime,
        name: str | None,
        limit: int,
    ) -> list[MetricPoint]:
        statement = select(MetricPoint).where(
            MetricPoint.project_id == project_id,
            MetricPoint.timestamp >= since,
        )
        if name:
            statement = statement.where(MetricPoint.name == name)
        statement = statement.order_by(MetricPoint.timestamp.desc()).limit(limit)
        return list((await self._session.scalars(statement)).all())

    async def metric_names(self, project_id: int, since: datetime) -> list[str]:
        statement = (
            select(MetricPoint.name)
            .where(MetricPoint.project_id == project_id, MetricPoint.timestamp >= since)
            .distinct()
            .order_by(MetricPoint.name)
        )
        return list((await self._session.scalars(statement)).all())

    async def transactions(self, project_id: int, limit: int) -> list[Transaction]:
        statement = (
            select(Transaction)
            .where(Transaction.project_id == project_id)
            .order_by(Transaction.started_at.desc())
            .limit(limit)
        )
        return list((await self._session.scalars(statement)).all())

    async def trace(self, project_id: int, trace_id: UUID) -> list[Transaction]:
        statement = (
            select(Transaction)
            .where(
                Transaction.project_id == project_id,
                Transaction.trace_id == trace_id,
            )
            .order_by(Transaction.started_at)
        )
        return list((await self._session.scalars(statement)).all())

    async def transaction_summary(
        self,
        project_id: int,
        since: datetime,
        release: str | None = None,
        environment: str | None = None,
    ) -> list[tuple[str, int | None, str | None]]:
        statement = select(
            Transaction.name,
            Transaction.duration_ms,
            Transaction.status,
        ).where(
            Transaction.project_id == project_id,
            Transaction.started_at >= since,
        )
        if release:
            statement = statement.where(Transaction.release == release)
        if environment:
            statement = statement.where(Transaction.environment == environment)
        rows = (await self._session.execute(statement.limit(20000))).all()
        return [(row[0], row[1], row[2]) for row in rows]

    async def transaction(self, project_id: int, transaction_id: UUID) -> Transaction | None:
        statement = select(Transaction).where(
            Transaction.project_id == project_id,
            Transaction.id == transaction_id,
        )
        return await self._session.scalar(statement)

    async def replays(
        self,
        project_id: int,
        limit: int,
    ) -> list[tuple[UUID, datetime, datetime, int]]:
        statement = (
            select(
                ReplaySegment.replay_id,
                func.min(ReplaySegment.timestamp),
                func.max(ReplaySegment.timestamp),
                func.count(),
            )
            .where(ReplaySegment.project_id == project_id)
            .group_by(ReplaySegment.replay_id)
            .order_by(func.max(ReplaySegment.timestamp).desc())
            .limit(limit)
        )
        rows = (await self._session.execute(statement)).all()
        return [(row[0], row[1], row[2], int(row[3])) for row in rows]

    async def replay_segments(
        self,
        project_id: int,
        replay_id: UUID,
    ) -> list[ReplaySegment]:
        statement = (
            select(ReplaySegment)
            .where(
                ReplaySegment.project_id == project_id,
                ReplaySegment.replay_id == replay_id,
            )
            .order_by(ReplaySegment.timestamp, ReplaySegment.segment_id)
        )
        return list((await self._session.scalars(statement)).all())

    async def profiles(self, project_id: int, limit: int) -> list[ProfileRecord]:
        statement = (
            select(ProfileRecord)
            .where(ProfileRecord.project_id == project_id)
            .order_by(ProfileRecord.timestamp.desc())
            .limit(limit)
        )
        return list((await self._session.scalars(statement)).all())

    async def profile(self, project_id: int, profile_id: UUID) -> ProfileRecord | None:
        statement = select(ProfileRecord).where(
            ProfileRecord.project_id == project_id,
            ProfileRecord.id == profile_id,
        )
        return await self._session.scalar(statement)

    async def logs(
        self,
        project_id: int,
        limit: int,
        level: str | None = None,
        query: str | None = None,
        since: datetime | None = None,
    ) -> list[LogRecord]:
        statement = select(LogRecord).where(LogRecord.project_id == project_id)
        if level:
            statement = statement.where(LogRecord.level == level)
        if query:
            statement = statement.where(LogRecord.body.ilike(f"%{query}%"))
        if since:
            statement = statement.where(LogRecord.timestamp >= since)
        statement = statement.order_by(LogRecord.timestamp.desc()).limit(limit)
        return list((await self._session.scalars(statement)).all())

    async def logs_for_organization(
        self,
        organization_id: int,
        limit: int,
        level: str | None = None,
        query: str | None = None,
        since: datetime | None = None,
    ) -> list[LogRecord]:
        from errata.domains.projects.models import Project

        statement = (
            select(LogRecord)
            .join(Project, Project.id == LogRecord.project_id)
            .where(Project.organization_id == organization_id)
        )
        if level:
            statement = statement.where(LogRecord.level == level)
        if query:
            statement = statement.where(LogRecord.body.ilike(f"%{query}%"))
        if since:
            statement = statement.where(LogRecord.timestamp >= since)
        statement = statement.order_by(LogRecord.timestamp.desc()).limit(limit)
        return list((await self._session.scalars(statement)).all())

    async def check_ins(
        self,
        organization_id: int,
        limit: int,
        monitor_slug: str | None = None,
    ) -> list[CheckIn]:
        from errata.domains.projects.models import Project

        statement = (
            select(CheckIn)
            .join(Project, Project.id == CheckIn.project_id)
            .where(Project.organization_id == organization_id)
        )
        if monitor_slug:
            statement = statement.where(CheckIn.monitor_slug == monitor_slug)
        statement = statement.order_by(CheckIn.timestamp.desc()).limit(limit)
        return list((await self._session.scalars(statement)).all())

    async def user_reports_for_issue(self, issue_id: int, limit: int) -> list[UserReport]:
        statement = (
            select(UserReport)
            .join(Event, Event.event_id == UserReport.event_id)
            .where(Event.issue_id == issue_id)
            .order_by(UserReport.timestamp.desc())
            .limit(limit)
        )
        return list((await self._session.scalars(statement)).all())


def _values(record: TelemetryRecord) -> dict[str, Any]:
    mapper = inspect(record).mapper
    return {attribute.key: getattr(record, attribute.key) for attribute in mapper.column_attrs}
