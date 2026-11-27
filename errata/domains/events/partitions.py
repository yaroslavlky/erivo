"""Ежедневные UTC-партиции и retention."""

import re
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, select, text, tuple_

from errata.core.db import Database
from errata.core.settings import Settings
from errata.domains.alerts.models import AlertDelivery, NotificationOutbox
from errata.domains.events.models import EventReceipt
from errata.domains.issues.models import Issue, IssueStatBucket
from errata.domains.outcomes.models import Outcome

PARTITION = re.compile(r"^events_(\d{8})$")


def partition_name(day: date) -> str:
    return f"events_{day.strftime('%Y%m%d')}"


def partition_days(today: date, ahead: int) -> list[date]:
    return [today + timedelta(days=offset) for offset in range(-1, ahead + 1)]


class PartitionManager:
    def __init__(self, database: Database, settings: Settings) -> None:
        self._database = database
        self._settings = settings

    async def maintain(self) -> None:
        today = datetime.now(UTC).date()
        cutoff = today - timedelta(days=self._settings.EVENT_RETENTION_DAYS)
        async with self._database.transaction() as session:
            await session.execute(text("SELECT pg_advisory_xact_lock(850123)"))
            for day in partition_days(today, self._settings.PARTITION_AHEAD_DAYS):
                name = partition_name(day)
                end = day + timedelta(days=1)
                await session.execute(
                    text(
                        f"CREATE TABLE IF NOT EXISTS {name} "
                        "PARTITION OF events "
                        f"FOR VALUES FROM ('{day} 00:00:00+00') "
                        f"TO ('{end} 00:00:00+00')"
                    )
                )
            rows = (
                await session.execute(
                    text(
                        "SELECT c.relname AS name "
                        "FROM pg_inherits i "
                        "JOIN pg_class c ON c.oid=i.inhrelid "
                        "WHERE i.inhparent='events'::regclass"
                    )
                )
            ).all()
            for row in rows:
                name = row[0]
                match = PARTITION.fullmatch(name)
                if match and datetime.strptime(match[1], "%Y%m%d").date() < cutoff:
                    await session.execute(text(f"DROP TABLE {name}"))

    async def cleanup(self) -> None:
        now = datetime.now(UTC)
        event_cutoff = now - timedelta(days=self._settings.EVENT_RETENTION_DAYS)
        issue_cutoff = now - timedelta(days=self._settings.ISSUE_RETENTION_DAYS)

        async with self._database.transaction() as session:
            await session.execute(
                delete(EventReceipt).where(
                    tuple_(EventReceipt.project_id, EventReceipt.event_id).in_(
                        select(EventReceipt.project_id, EventReceipt.event_id)
                        .where(EventReceipt.received_at < event_cutoff)
                        .limit(1000)
                        .with_for_update(skip_locked=True)
                    )
                )
            )
            await session.execute(
                delete(IssueStatBucket).where(
                    tuple_(IssueStatBucket.issue_id, IssueStatBucket.bucket).in_(
                        select(IssueStatBucket.issue_id, IssueStatBucket.bucket)
                        .where(IssueStatBucket.bucket < event_cutoff)
                        .limit(1000)
                        .with_for_update(skip_locked=True)
                    )
                )
            )
            await session.execute(delete(Outcome).where(Outcome.bucket < event_cutoff))
            await session.execute(delete(Issue).where(Issue.last_seen < issue_cutoff))
            await session.execute(
                delete(AlertDelivery).where(AlertDelivery.created_at < issue_cutoff)
            )
            await session.execute(
                delete(NotificationOutbox).where(NotificationOutbox.processed_at < issue_cutoff)
            )
