"""Сжатие ответов API до размера, пригодного для контекста LLM."""

from typing import Any

import orjson

MAX_TOOL_BYTES = 256 * 1024
MAX_FRAMES = 30
MAX_BREADCRUMBS = 50
MAX_SPANS = 200


def compact_event(event: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = {
        key: event[key]
        for key in (
            "eventID",
            "id",
            "groupID",
            "dateCreated",
            "timestamp",
            "level",
            "platform",
            "type",
            "title",
            "message",
            "culprit",
            "release",
            "environment",
            "transaction",
        )
        if key in event
    }

    exception = event.get("exception")
    if isinstance(exception, dict):
        result["exception"] = {
            "values": [_compact_exception(value) for value in exception.get("values", [])]
        }

    breadcrumbs = event.get("breadcrumbs")
    if isinstance(breadcrumbs, dict):
        values = breadcrumbs.get("values") or []
        result["breadcrumbs"] = [
            {
                key: item[key]
                for key in ("timestamp", "type", "category", "level", "message")
                if key in item
            }
            for item in values[-MAX_BREADCRUMBS:]
        ]

    tags = event.get("tags")
    if isinstance(tags, dict):
        result["tags"] = tags

    trace = (event.get("contexts") or {}).get("trace")
    if isinstance(trace, dict):
        result["trace"] = {
            key: trace[key]
            for key in ("trace_id", "span_id", "parent_span_id", "op", "status")
            if key in trace
        }

    request = event.get("request")
    if isinstance(request, dict):
        result["request"] = {
            key: request[key] for key in ("url", "method", "status_code") if key in request
        }

    user = event.get("user")
    if isinstance(user, dict):
        result["user"] = {key: user[key] for key in ("id",) if key in user}

    return fit(result)


def _compact_exception(value: dict[str, Any]) -> dict[str, Any]:
    result = {key: value[key] for key in ("type", "value", "module", "mechanism") if key in value}
    stacktrace = value.get("stacktrace")
    if isinstance(stacktrace, dict):
        frames = stacktrace.get("frames") or []
        result["stacktrace"] = {
            "frames": [
                {
                    key: frame[key]
                    for key in (
                        "filename",
                        "abs_path",
                        "function",
                        "module",
                        "lineno",
                        "colno",
                        "in_app",
                    )
                    if key in frame
                }
                for frame in frames[-MAX_FRAMES:]
            ]
        }
    return result


def compact_transaction(transaction: dict[str, Any]) -> dict[str, Any]:
    result = {
        key: transaction[key]
        for key in (
            "id",
            "project_id",
            "trace_id",
            "span_id",
            "parent_span_id",
            "name",
            "op",
            "status",
            "startedAt",
            "durationMs",
            "platform",
            "release",
            "environment",
            "tags",
            "measurements",
        )
        if key in transaction
    }
    spans = transaction.get("spans")
    if isinstance(spans, list):
        result["spans"] = [
            {
                key: span[key]
                for key in (
                    "span_id",
                    "parent_span_id",
                    "op",
                    "description",
                    "start_timestamp",
                    "timestamp",
                    "status",
                    "tags",
                )
                if key in span
            }
            for span in spans[:MAX_SPANS]
        ]
        result["span_count"] = len(spans)
    return fit(result)


def compact_user_report(report: dict[str, Any]) -> dict[str, Any]:
    return {
        key: report[key]
        for key in ("id", "eventId", "name", "comments", "timestamp")
        if key in report
    }


def fit(payload: dict[str, Any]) -> dict[str, Any]:
    if len(orjson.dumps(payload)) <= MAX_TOOL_BYTES:
        return payload

    payload = dict(payload)
    if "breadcrumbs" in payload:
        payload["breadcrumbs"] = payload["breadcrumbs"][-10:]
    if "events" in payload:
        payload["events"] = payload["events"][:2]
    for value in (payload.get("exception") or {}).get("values", []):
        stacktrace = value.get("stacktrace")
        if isinstance(stacktrace, dict):
            stacktrace["frames"] = (stacktrace.get("frames") or [])[-10:]
    if "spans" in payload:
        payload["spans"] = payload["spans"][:50]
    if len(orjson.dumps(payload)) <= MAX_TOOL_BYTES:
        payload["truncated"] = True
        return payload

    return {
        "truncated": True,
        "reason": "response exceeded MCP size limit",
        "summary": {
            key: payload[key]
            for key in ("eventID", "id", "title", "message", "level", "timestamp")
            if key in payload
        },
    }
