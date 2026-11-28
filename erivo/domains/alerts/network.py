"""Безопасные webhook-вызовы: запрет private/loopback/metadata адресов."""

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit


class UnsafeWebhookError(ValueError):
    pass


async def ensure_public_url(url: str, *, allow_private: bool) -> None:
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise UnsafeWebhookError("webhook must be an http(s) URL")
    if allow_private:
        return

    host = parsed.hostname
    try:
        addresses = await asyncio.to_thread(
            socket.getaddrinfo,
            host,
            parsed.port or (443 if parsed.scheme == "https" else 80),
            type=socket.SOCK_STREAM,
        )
    except socket.gaierror as exc:
        raise UnsafeWebhookError("webhook host cannot be resolved") from exc

    for address in addresses:
        ip = ipaddress.ip_address(address[4][0])
        if not ip.is_global:
            raise UnsafeWebhookError("webhook target resolves to a private address")
