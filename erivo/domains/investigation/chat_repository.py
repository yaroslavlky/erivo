from datetime import datetime, timedelta

from sqlalchemy import distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from erivo.domains.issues.models import Issue, IssueOccurrence
from erivo.domains.telemetry.models import LogRecord, Transaction


class ChatRepository:
    def __init__(self, session: AsyncSession, project_id: int, now: datetime) -> None:
        self._session = session
        self._project_id = project_id
        self._now = now
        self._since = now - timedelta(days=1)

    async def latest_unresolved(self, issue_id: int | None) -> list[dict[str, int | bool]]:
        query = (
            select(
                Issue.times_seen,
                (Issue.first_seen >= self._since).label("new_in_24h"),
                (Issue.last_seen >= self._since).label("active_in_24h"),
                (Issue.id == issue_id).label("is_selected"),
            )
            .where(Issue.project_id == self._project_id, Issue.status == "unresolved")
            .order_by(Issue.last_seen.desc(), Issue.id.desc())
            .limit(5)
        )
        return [dict(row) for row in (await self._session.execute(query)).mappings()]

    async def selected_issue(self, issue_id: int) -> dict[str, int | bool] | None:
        query = select(
            Issue.times_seen,
            (Issue.status == "unresolved").label("unresolved"),
            (Issue.first_seen >= self._since).label("new_in_24h"),
        ).where(Issue.project_id == self._project_id, Issue.id == issue_id)
        row = (await self._session.execute(query)).mappings().one_or_none()
        return dict(row) if row is not None else None

    async def errors(self, issue_id: int | None = None) -> dict[str, int]:
        # Occurrences survive payload sampling. Use receipt time for both periods.
        occurrence = IssueOccurrence
        recent = occurrence.received_at >= self._since
        query = select(
            func.count().filter(recent).label("errors_24h"),
            func.count().filter(~recent).label("errors_previous_24h"),
            func.count(distinct(func.nullif(occurrence.release, "")))
            .filter(recent)
            .label("distinct_releases_24h"),
            func.count(distinct(func.nullif(occurrence.environment, "")))
            .filter(recent)
            .label("distinct_environments_24h"),
        ).where(
            occurrence.project_id == self._project_id,
            occurrence.received_at >= self._since - timedelta(days=1),
            occurrence.received_at < self._now,
        )
        if issue_id is not None:
            query = query.where(occurrence.issue_id == issue_id)
        return dict((await self._session.execute(query)).mappings().one())

    async def telemetry(self) -> dict[str, int | None]:
        tx = Transaction
        transactions = select(
            func.count(),
            func.count(distinct(tx.trace_id)),
            func.count().filter(tx.status.not_in(("ok", ""))),
            func.avg(tx.duration_ms).filter(tx.duration_ms >= 0),
        ).where(
            tx.project_id == self._project_id,
            tx.started_at >= self._since,
            tx.started_at < self._now,
        )
        count, traces, failed, average = (await self._session.execute(transactions)).one()
        logs = select(
            func.count(), func.count().filter(LogRecord.level.in_(("error", "fatal")))
        ).where(
            LogRecord.project_id == self._project_id,
            LogRecord.timestamp >= self._since,
            LogRecord.timestamp < self._now,
        )
        entries, errors = (await self._session.execute(logs)).one()
        return {
            "transactions_24h": count,
            "distinct_transaction_traces_24h": traces,
            "failed_transactions_24h": failed,
            "avg_transaction_ms_24h": round(average) if average is not None else None,
            "logs_24h": entries,
            "error_or_fatal_logs_24h": errors,
        }
