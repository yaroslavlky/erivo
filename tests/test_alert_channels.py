from erivo.core.crypto import SecretBox
from erivo.domains.alerts.models import AlertRule
from erivo.domains.alerts.schemas import Action, RuleIn, RuleOut
from erivo.domains.alerts.service import rule_values


def test_rule_round_trip_preserves_redacted_settings_after_channel_reordering() -> None:
    secrets = SecretBox("test-secret-key")
    initial = RuleIn(
        name="Delivery rule",
        kind="new_issue",
        actions=[
            Action(type="webhook", url="https://example.invalid/webhook", secret="signing-key"),
            Action(type="telegram", chat_id="123", token="bot-token"),
        ],
    )
    values = rule_values(initial, secrets)
    for action in values["actions"]:
        action.pop("id")
    current = AlertRule(id=42, project_id=1, **values)
    redacted = RuleOut.model_validate(current).redacted()
    assert redacted.actions[0]["configured"] == ["url", "secret"]
    assert redacted.actions[1]["configured"] == ["token"]
    assert not {"url", "secret", "token"}.intersection(redacted.actions[0])

    update = initial.model_copy(
        update={
            "name": "Renamed",
            "actions": [
                Action.model_validate(
                    {key: value for key, value in action.items() if key != "configured"}
                )
                for action in reversed(redacted.actions)
            ],
        }
    )
    result = rule_values(update, secrets, current)

    assert result["name"] == "Renamed"
    first, second = (secrets.decrypt_action(action) for action in result["actions"])
    assert first["token"] == "bot-token"
    assert second["url"] == "https://example.invalid/webhook"
    assert second["secret"] == "signing-key"
    assert [first["id"], second["id"]] == [action["id"] for action in reversed(redacted.actions)]
