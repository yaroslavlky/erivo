import pytest

from errata.domains.pipeline.fingerprint import fingerprint, normalize_message


@pytest.mark.parametrize(
    "platform,filename",
    [
        ("python", "app.py"),
        ("javascript", "app.aabbccdd.js"),
        ("go", "main.go"),
        ("java", "Main.java"),
    ],
)
def test_fingerprint_ignores_line_number(platform, filename):
    frame = {"filename": filename, "function": "main", "lineno": 2, "in_app": True}
    event = {
        "platform": platform,
        "exception": {
            "values": [{"type": "ValueError", "value": "one", "stacktrace": {"frames": [frame]}}]
        },
    }
    first = fingerprint(event)
    frame["lineno"] = 200
    assert first.hash == fingerprint(event).hash


def test_fingerprint_bundle_hash_ignored():
    def event(filename):
        return {
            "exception": {
                "values": [
                    {
                        "type": "Error",
                        "stacktrace": {"frames": [{"filename": filename, "function": "x"}]},
                    }
                ]
            }
        }

    assert fingerprint(event("app.abc12345.js")).hash == fingerprint(event("app.abc98765.js")).hash


def test_fingerprint_type_changes_group():
    assert (
        fingerprint({"exception": {"values": [{"type": "Error", "value": "x"}]}}).hash
        != fingerprint({"exception": {"values": [{"type": "Other", "value": "x"}]}}).hash
    )


def test_custom_fingerprint_replaces_default():
    assert (
        fingerprint({"message": "one", "fingerprint": ["custom"]}).hash
        == fingerprint({"message": "two", "fingerprint": ["custom"]}).hash
    )
    assert (
        fingerprint({"message": "one", "fingerprint": ["{{ default }}", "custom"]}).hash
        != fingerprint({"message": "two", "fingerprint": ["{{ default }}", "custom"]}).hash
    )


def test_message_normalizes_dynamic_values():
    assert normalize_message("request 42 failed 0x1234") == normalize_message(
        "request 72 failed 0x9876"
    )
