from errata.domains.pipeline.scrub import FILTERED, Scrubber


def test_scrubber_removes_secrets_and_nested_values():
    scrubber = Scrubber()
    result = scrubber.scrub(
        {
            "user": {"email": "user@example.com", "ip_address": "1.2.3.4"},
            "request": {"headers": {"Authorization": "Bearer secret"}},
            "tags": {"token": "secret", "region": "eu"},
            "vars": {"password": "hunter2", "safe": 1},
        }
    )
    assert result["request"]["headers"]["Authorization"] == FILTERED
    assert result["tags"]["token"] == FILTERED
    assert result["tags"]["region"] == "eu"
    assert result["vars"]["password"] == FILTERED
    assert result["vars"]["safe"] == 1


def test_scrubber_can_remove_pii_when_enabled():
    scrubber = Scrubber({"email": True, "ip": True})
    result = scrubber.scrub({"user": {"email": "user@example.com", "ip_address": "1.2.3.4"}})
    assert result["user"]["email"] == FILTERED
    assert result["user"]["ip_address"] == FILTERED
