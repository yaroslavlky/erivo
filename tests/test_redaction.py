from errata.domains.events.redaction import redact_event


def test_redacts_sensitive_local_variables_and_headers():
    event = {
        "vars": {
            "password": "hunter2",
            "token": "secret",
            "user_email": "user@example.com",
            "nested": {"session": "abc", "safe": 1},
        },
        "request": {"headers": {"Authorization": "Bearer secret", "Accept": "json"}},
    }
    result = redact_event(event)
    assert result["vars"]["password"] == "[Filtered]"
    assert result["vars"]["token"] == "[Filtered]"
    assert result["vars"]["user_email"] == "user@example.com"
    assert result["vars"]["nested"]["session"] == "[Filtered]"
    assert result["vars"]["nested"]["safe"] == 1
    assert result["request"]["headers"]["Authorization"] == "[Filtered]"
    assert result["request"]["headers"]["Accept"] == "json"


def test_redacts_sensitive_tag_pairs():
    assert redact_event({"tags": [["token", "secret"], ["region", "eu"]]}) == {
        "tags": [["token", "[Filtered]"], ["region", "eu"]]
    }
