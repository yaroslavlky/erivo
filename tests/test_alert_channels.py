import httpx
import orjson

from erivo.core.crypto import SecretBox
from erivo.core.settings import Settings
from erivo.domains.alerts.channels import channel, format_telegram_alert
from erivo.domains.alerts.models import AlertRule
from erivo.domains.alerts.schemas import Action, RuleIn, RuleOut
from erivo.domains.alerts.service import rule_values


async def test_telegram_sends_formatted_issue_with_details_and_link() -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        body = orjson.loads(request.content)
        assert body["chat_id"] == "123"
        assert body["parse_mode"] == "HTML"
        assert body["link_preview_options"] == {"is_disabled": True}
        assert body["text"] == (
            "<b>New issue #17</b>\n"
            "<i>web · Error · 3 occurrences</i>\n\n"
            "<blockquote>TimeoutError: &lt;gateway&gt; &amp; upstream</blockquote>\n\n"
            "<code>payments.py in charge</code>\n"
            "Release <code>v1.2</code>"
        )
        assert body["reply_markup"] == {
            "inline_keyboard": [
                [{"text": "Open issue", "url": "https://erivo.example/o/acme/issues/187"}]
            ]
        }
        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
        telegram = channel(
            Settings(PUBLIC_URL="https://erivo.example/", ALLOW_PRIVATE_WEBHOOKS=True),
            {"type": "telegram", "chat_id": "123", "token": "test-token"},
            client,
        )
        await telegram.send(
            {
                "kind": "new_issue",
                "title": "TimeoutError: <gateway> & upstream",
                "project_id": 1,
                "organization_slug": "acme",
                "project_slug": "web",
                "issue_id": 187,
                "issue_number": 17,
                "level": "error",
                "occurrences": 3,
                "culprit": "payments.py in charge",
                "release": "v1.2",
            }
        )


def test_telegram_test_notification_links_to_rules_without_issue_fields() -> None:
    message = format_telegram_alert(
        {
            "kind": "test",
            "title": "Check delivery",
            "project_id": 1,
            "project_slug": "web",
            "organization_slug": "acme",
            "issue_id": None,
        },
        "http://localhost:8000",
    )
    assert message["text"] == (
        "<b>Test notification</b>\n<i>web</i>\n\n<blockquote>Check delivery</blockquote>"
    )
    assert message["reply_markup"] == {
        "inline_keyboard": [
            [{"text": "Open alert rules", "url": "http://127.0.0.1:8000/o/acme/p/web/alerts"}]
        ]
    }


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
