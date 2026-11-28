"""Разбор non-error Sentry envelope items в строки телеметрии."""

from datetime import UTC, datetime
from typing import Any, cast
from uuid import UUID, uuid4

import orjson

from errata.domains.ingest.buffer import Entry
from errata.domains.pipeline.scrub import Scrubber
from errata.domains.telemetry.models import (
    CheckIn,
    LogRecord,
    MetricPoint,
    ProfileRecord,
    ReplaySegment,
    Session,
    Transaction,
    UserReport,
)

TelemetryRecord = (
    Transaction | LogRecord | CheckIn | UserReport | Session | ReplaySegment | ProfileRecord
)


def parse_telemetry(entry: Entry, scrubber: Scrubber) -> TelemetryRecord | None:
    try:
        raw = orjson.loads(entry.payload)
    except (orjson.JSONDecodeError, TypeError):
        return None
    if not isinstance(raw, dict):
        raw = {"events": raw}
    data = cast(dict[str, Any], scrubber.scrub(raw))
    received = datetime.fromtimestamp(entry.received_ms / 1000, UTC)
    event_id = _uuid(entry.event_id) or uuid4()

    if entry.type == "transaction":
        return _transaction(entry, data, received, event_id)
    if entry.type == "log":
        return _log(entry, data, received)
    if entry.type == "check_in":
        return _check_in(entry, data, received)
    if entry.type == "user_report":
        return _user_report(entry, data, received, event_id)
    if entry.type == "session":
        return _session(entry, data, received)
    if entry.type in ("replay_event", "replay_recording"):
        return _replay(entry, data, received)
    if entry.type in ("profile", "profile_chunk"):
        return _profile(entry, data, received)
    return None


def _transaction(
    entry: Entry,
    data: dict[str, Any],
    received: datetime,
    event_id: UUID,
) -> Transaction:
    trace = _dict(_dict(data.get("contexts")).get("trace"))
    started = _time(data.get("start_timestamp"), received)
    finished = _time(data.get("timestamp"), received)
    duration = max(0, int((finished - started).total_seconds() * 1000))
    return Transaction(
        id=event_id,
        project_id=entry.project_id,
        trace_id=_uuid(trace.get("trace_id")),
        span_id=_span(trace.get("span_id")),
        parent_span_id=_span(trace.get("parent_span_id")),
        name=str(data.get("transaction") or data.get("message") or "unknown")[:512],
        op=_optional_str(trace.get("op")),
        status=_optional_str(data.get("status") or trace.get("status")),
        started_at=started,
        finished_at=finished,
        duration_ms=duration,
        platform=_optional_str(data.get("platform")),
        release=_optional_str(data.get("release")),
        environment=_optional_str(data.get("environment")),
        tags=_tags(data.get("tags")),
        measurements=_dict(data.get("measurements")),
        spans=list(data.get("spans") or []),
        payload=data,
        received_at=received,
    )


def _log(entry: Entry, data: dict[str, Any], received: datetime) -> LogRecord:
    return LogRecord(
        id=uuid4(),
        project_id=entry.project_id,
        timestamp=_time(data.get("timestamp"), received),
        level=str(data.get("level") or "info")[:16],
        body=str(data.get("body") or data.get("message") or "")[:8192],
        trace_id=_uuid(data.get("trace_id")),
        span_id=_span(data.get("span_id")),
        attributes=_dict(data.get("attributes")),
        payload=data,
        received_at=received,
    )


def _check_in(entry: Entry, data: dict[str, Any], received: datetime) -> CheckIn:
    return CheckIn(
        id=_uuid(data.get("check_in_id")) or uuid4(),
        project_id=entry.project_id,
        monitor_slug=str(data.get("monitor_slug") or "unknown")[:128],
        status=str(data.get("status") or "unknown")[:16],
        duration_ms=_int(data.get("duration")),
        timestamp=_time(data.get("timestamp"), received),
        payload=data,
        received_at=received,
    )


def _user_report(
    entry: Entry,
    data: dict[str, Any],
    received: datetime,
    event_id: UUID,
) -> UserReport:
    return UserReport(
        id=_uuid(data.get("id")) or event_id,
        project_id=entry.project_id,
        event_id=_uuid(data.get("event_id")),
        name=_optional_str(data.get("name")),
        email=_optional_str(data.get("email")),
        comments=str(data.get("comments") or "")[:8192],
        timestamp=_time(data.get("timestamp"), received),
        payload=data,
        received_at=received,
    )


def _replay(
    entry: Entry,
    data: dict[str, Any],
    received: datetime,
) -> ReplaySegment | None:
    replay_id = _uuid(data.get("replay_id")) or _uuid(data.get("event_id")) or _uuid(entry.event_id)
    if replay_id is None:
        return None
    segment_id = _int(data.get("segment_id")) or _int(data.get("segment")) or 0
    return ReplaySegment(
        project_id=entry.project_id,
        replay_id=replay_id,
        segment_id=segment_id,
        kind="event" if entry.type == "replay_event" else "recording",
        timestamp=_time(data.get("timestamp"), received),
        payload=data,
        received_at=received,
    )


def _profile(
    entry: Entry,
    data: dict[str, Any],
    received: datetime,
) -> ProfileRecord:
    return ProfileRecord(
        id=_uuid(entry.event_id) or uuid4(),
        project_id=entry.project_id,
        transaction_id=_uuid(data.get("transaction_id")),
        timestamp=_time(data.get("timestamp"), received),
        platform=_optional_str(data.get("platform")),
        release=_optional_str(data.get("release")),
        environment=_optional_str(data.get("environment")),
        payload=data,
        received_at=received,
    )


def _session(entry: Entry, data: dict[str, Any], received: datetime) -> Session:
    return Session(
        project_id=entry.project_id,
        sid=str(data.get("sid") or uuid4().hex)[:128],
        did=_optional_str(data.get("did")),
        started_at=_time(data.get("started"), received),
        status=str(data.get("status") or "unknown")[:16],
        errors=_int(data.get("errors")) or 0,
        duration_ms=_int(data.get("duration")),
        release=_optional_str(data.get("release")),
        environment=_optional_str(data.get("environment")),
        attributes=_dict(data.get("attrs")),
        payload=data,
        received_at=received,
    )


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _optional_str(value: Any) -> str | None:
    return str(value)[:512] if value not in (None, "") else None


def _int(value: Any) -> int | None:
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _span(value: Any) -> str | None:
    return str(value)[:32] if value else None


def _uuid(value: Any) -> UUID | None:
    if not value:
        return None
    try:
        return UUID(str(value).replace("-", ""))
    except (ValueError, AttributeError):
        return None


def _time(value: Any, fallback: datetime) -> datetime:
    if value is None:
        return fallback
    try:
        if isinstance(value, str):
            result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        else:
            result = datetime.fromtimestamp(float(value), UTC)
        if result.tzinfo is None:
            result = result.replace(tzinfo=UTC)
        return result.astimezone(UTC)
    except (ValueError, TypeError, OverflowError, OSError):
        return fallback


def _tags(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, list):
        return {
            str(item[0]): item[1] for item in value if isinstance(item, list) and len(item) == 2
        }
    return {}


def parse_metrics(entry: Entry, scrubber: Scrubber) -> list[MetricPoint]:
    try:
        payload = orjson.loads(entry.payload)
    except (orjson.JSONDecodeError, TypeError):
        return []
    if not isinstance(payload, dict):
        return []
    received = datetime.fromtimestamp(entry.received_ms / 1000, UTC)
    result: list[MetricPoint] = []
    for item in payload.get("items") or []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "")[:200]
        metric_type = str(item.get("type") or "")
        try:
            value = float(item["value"])
        except (KeyError, TypeError, ValueError):
            continue
        if not name or metric_type not in ("counter", "gauge", "distribution"):
            continue
        result.append(
            MetricPoint(
                project_id=entry.project_id,
                timestamp=_time(item.get("timestamp"), received),
                metric_type=metric_type,
                name=name,
                value=value,
                unit=_optional_str(item.get("unit")),
                trace_id=_uuid(item.get("trace_id")),
                span_id=_span(item.get("span_id")),
                attributes=scrubber.scrub(item.get("attributes") or {}),
                received_at=received,
            )
        )
    return result
