from datetime import UTC, datetime
from uuid import uuid4

import orjson

from errata.domains.ingest.buffer import Entry
from errata.domains.pipeline.scrub import Scrubber
from errata.domains.telemetry.ingest import parse_telemetry
from errata.domains.telemetry.models import LogRecord, Transaction


def entry(item_type: str, payload: dict[str, object]) -> Entry:
    return Entry(
        project_id=1,
        type=item_type,
        event_id=uuid4().hex,
        received_ms=int(datetime.now(UTC).timestamp() * 1000),
        ip="127.0.0.1",
        payload=orjson.dumps(payload),
    )


def test_transaction_is_parsed_with_hex_span_id():
    trace_id = uuid4().hex
    span_id = uuid4().hex[:16]
    record = parse_telemetry(
        entry(
            "transaction",
            {
                "transaction": "GET /checkout",
                "start_timestamp": datetime.now(UTC).isoformat(),
                "timestamp": datetime.now(UTC).isoformat(),
                "contexts": {
                    "trace": {
                        "trace_id": trace_id,
                        "span_id": span_id,
                        "op": "http.server",
                        "status": "ok",
                    }
                },
                "tags": {"region": "eu"},
            },
        ),
        Scrubber(),
    )
    assert isinstance(record, Transaction)
    assert record.span_id == span_id
    assert record.status == "ok"
    assert record.tags["region"] == "eu"


def test_log_scrubs_secret_attributes():
    record = parse_telemetry(
        entry(
            "log",
            {
                "timestamp": datetime.now(UTC).isoformat(),
                "level": "error",
                "body": "failed",
                "attributes": {"token": "secret", "service": "web"},
            },
        ),
        Scrubber(),
    )
    assert isinstance(record, LogRecord)
    assert record.attributes["token"] == "[Filtered]"
    assert record.attributes["service"] == "web"
