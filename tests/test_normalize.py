from datetime import UTC, datetime

import orjson
import zstandard

from erivo.domains.ingest.buffer import Entry
from erivo.domains.pipeline.normalize import normalize


def test_normalization_auto_ip_future_timestamp():
    now = datetime.now(UTC)
    entry = Entry(
        1,
        "event",
        "ab" * 16,
        int(now.timestamp() * 1000),
        "1.2.3.4",
        orjson.dumps(
            {
                "timestamp": "2099-01-01T00:00:00Z",
                "user": {"ip_address": "{{auto}}"},
                "tags": [["foo", "bar"]],
                "message": "failure",
                "breadcrumbs": {"values": [{"category": "navigation", "message": "opened page"}]},
            }
        ),
    )
    event = normalize(entry)
    assert event.timestamp == event.received
    assert event.tags["foo"] == "bar"
    payload = orjson.loads(zstandard.ZstdDecompressor().decompress(event.payload))
    assert payload["user"]["ip_address"] == "1.2.3.4"
    assert payload["breadcrumbs"]["values"][0]["category"] == "navigation"
