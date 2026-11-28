"""Каналы уведомлений."""

import hashlib
import hmac
from email.message import EmailMessage
from typing import Any, Protocol
from urllib.parse import unquote, urlsplit

import aiosmtplib
import httpx
import orjson

from errata.core.settings import Settings
from errata.domains.alerts.network import ensure_public_url


class NotificationChannel(Protocol):
    async def send(self, payload: dict[str, Any]) -> None: ...


def format_alert(payload: dict[str, Any]) -> str:
    return (
        f"{payload.get('kind')}: {payload.get('title', '')} "
        f"(project {payload.get('project_id')}, issue {payload.get('issue_id')})"
    )


class Webhook:
    def __init__(
        self,
        client: httpx.AsyncClient,
        url: str,
        secret: str = "",
        allow_private: bool = False,
    ) -> None:
        self._client = client
        self._url = url
        self._secret = secret
        self._allow_private = allow_private

    async def send(self, payload: dict[str, Any]) -> None:
        await ensure_public_url(self._url, allow_private=self._allow_private)
        data = orjson.dumps(payload)
        signature = hmac.new(
            self._secret.encode(),
            data,
            hashlib.sha256,
        ).hexdigest()
        response = await self._client.post(
            self._url,
            content=data,
            headers={
                "Content-Type": "application/json",
                "X-Errata-Signature": f"sha256={signature}",
            },
        )
        response.raise_for_status()


class Slack(Webhook):
    async def send(self, payload: dict[str, Any]) -> None:
        await super().send({"text": format_alert(payload)})


class Telegram(Webhook):
    def __init__(
        self,
        client: httpx.AsyncClient,
        token: str,
        chat_id: str,
        allow_private: bool = False,
    ) -> None:
        super().__init__(
            client,
            f"https://api.telegram.org/bot{token}/sendMessage",
            allow_private=allow_private,
        )
        self._chat_id = chat_id

    async def send(self, payload: dict[str, Any]) -> None:
        await super().send({"chat_id": self._chat_id, "text": format_alert(payload)})


class Email:
    def __init__(self, url: str, to: str, sender: str) -> None:
        self._url = url
        self._to = to
        self._sender = sender

    async def send(self, payload: dict[str, Any]) -> None:
        parsed = urlsplit(self._url)
        message = EmailMessage()
        message["From"] = self._sender
        message["To"] = self._to
        message["Subject"] = f"Errata: {payload.get('kind', 'alert')}"
        message.set_content(format_alert(payload))
        await aiosmtplib.send(
            message,
            hostname=parsed.hostname,
            port=parsed.port or (465 if parsed.scheme == "smtps" else 587),
            username=unquote(parsed.username) if parsed.username else None,
            password=unquote(parsed.password) if parsed.password else None,
            use_tls=parsed.scheme == "smtps",
            timeout=15,
        )


def channel(
    settings: Settings,
    action: dict[str, Any],
    client: httpx.AsyncClient,
) -> NotificationChannel:
    kind = action["type"]
    if kind == "webhook":
        return Webhook(
            client,
            action["url"],
            action.get("secret", ""),
            settings.ALLOW_PRIVATE_WEBHOOKS,
        )
    if kind == "slack":
        return Slack(
            client,
            action["url"],
            allow_private=settings.ALLOW_PRIVATE_WEBHOOKS,
        )
    if kind == "telegram":
        return Telegram(
            client,
            action["token"],
            action["chat_id"],
            settings.ALLOW_PRIVATE_WEBHOOKS,
        )
    if kind == "email":
        return Email(
            settings.EMAIL_URL,
            action["to"],
            action.get("from", "errata@localhost"),
        )
    raise ValueError("unknown notification channel")
