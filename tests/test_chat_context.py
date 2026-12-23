from datetime import UTC, datetime, timedelta
from uuid import uuid4

import orjson
from test_investigation import PRIVATE
from test_investigation import resources as resources

from erivo.domains.investigation.chat_context import chat_context
from erivo.domains.issues.models import Issue, IssueOccurrence
from erivo.domains.projects.models import Project
from erivo.domains.telemetry.models import LogRecord, Transaction


async def test_context_is_bounded_and_scoped_to_project_and_issue(resources):
    db, _, _ = resources
    now = datetime.now(UTC)
    async with db.transaction() as session:
        session.add(Project(id=2, organization_id=2, name=PRIVATE, slug="other"))
        await session.flush()
        for issue_id in range(5, 9):
            session.add(
                Issue(
                    id=issue_id,
                    project_id=2 if issue_id == 8 else 1,
                    short_id=issue_id,
                    title=PRIVATE,
                    culprit=PRIVATE,
                    level=PRIVATE,
                    platform=PRIVATE,
                    type=PRIVATE,
                    meta={},
                    first_seen=now,
                    last_seen=now,
                    times_seen=issue_id,
                )
            )
        await session.flush()
        for issue_id, hours in [(1, 25), (1, 49), (2, 1), (8, 1)]:
            session.add(
                IssueOccurrence(
                    project_id=2 if issue_id == 8 else 1,
                    issue_id=issue_id,
                    event_id=uuid4(),
                    timestamp=now,
                    received_at=now - timedelta(hours=hours),
                    level=PRIVATE,
                    platform=PRIVATE,
                    release="",
                    environment=None,
                    tags={"private": PRIVATE},
                )
            )
        facts = await chat_context(session, 1, 1)
        assert facts["errors_24h"] == 3 and facts["errors_previous_24h"] == 1
        assert facts["distinct_releases_24h"] == facts["distinct_environments_24h"] == 2
        assert [issue["times_seen"] for issue in facts["latest_unresolved"]] == [7, 6, 5, 2, 2]
        assert facts["selected_issue"] == {
            "times_seen": 2,
            "unresolved": True,
            "new_in_24h": False,
            "errors_24h": 2,
            "errors_previous_24h": 1,
            "distinct_releases_24h": 2,
            "distinct_environments_24h": 2,
        }
        assert PRIVATE.encode() not in orjson.dumps(facts)
        assert "selected_issue" not in await chat_context(session, 1, 8)
        assert (await chat_context(session, 2, 8))["latest_unresolved"][0]["is_selected"]


async def test_context_aggregates_transactions_and_logs_without_sdk_strings(resources):
    db, _, _ = resources
    now = datetime.now(UTC)
    trace = uuid4()
    async with db.transaction() as session:
        for duration, status, hours in [(100, "ok", 1), (300, "error", 2), (900, "error", 25)]:
            seen = now - timedelta(hours=hours)
            session.add(
                Transaction(
                    project_id=1,
                    id=uuid4(),
                    trace_id=trace,
                    name=PRIVATE,
                    started_at=seen,
                    duration_ms=duration,
                    status=status,
                    payload={"secret": PRIVATE},
                )
            )
            session.add(
                LogRecord(
                    project_id=1,
                    id=uuid4(),
                    trace_id=trace,
                    body=PRIVATE,
                    level=status,
                    timestamp=seen,
                    payload={"secret": PRIVATE},
                )
            )
        facts = await chat_context(session, 1, None)
        assert facts["transactions_24h"] == facts["logs_24h"] == 2
        assert facts["failed_transactions_24h"] == facts["error_or_fatal_logs_24h"] == 1
        assert facts["distinct_transaction_traces_24h"] == 1
        assert facts["avg_transaction_ms_24h"] == 200
        assert "selected_issue" not in facts
        payload = orjson.dumps(facts)
        assert PRIVATE.encode() not in payload and trace.hex.encode() not in payload
