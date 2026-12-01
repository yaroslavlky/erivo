"""Keyset-курсоры и Link-заголовок в стиле Sentry."""

import base64
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

import orjson
from fastapi import Request, Response

from erivo.api.errors import DomainError


@dataclass(frozen=True, slots=True)
class Cursor[T]:
    value: T
    identifier: int
    previous: bool


def encode(value: datetime | int, identifier: int | str, previous: bool = False) -> str:
    payload = orjson.dumps([value, identifier, previous])
    return base64.urlsafe_b64encode(payload).decode().rstrip("=")


def decode[T](cursor: str, converter: Callable[[str], T]) -> Cursor[T]:
    try:
        padding = "=" * (-len(cursor) % 4)
        value, identifier, previous = orjson.loads(base64.urlsafe_b64decode(cursor + padding))
        return Cursor(
            value=converter(value),
            identifier=int(identifier),
            previous=bool(previous),
        )
    except (ValueError, TypeError, IndexError) as exc:
        raise DomainError(400, "invalid_cursor", "Invalid cursor") from exc


def set_links(
    request: Request,
    response: Response,
    previous: str | None,
    next_cursor: str | None,
    has_previous: bool,
    has_next: bool,
) -> None:
    parts: list[str] = []
    for relation, cursor, exists in (
        ("previous", previous, has_previous),
        ("next", next_cursor, has_next),
    ):
        url = request.url.include_query_params(cursor=cursor or "")
        cursor_value = cursor or ""
        parts.append(
            f'<{url}>; rel="{relation}"; results="{str(exists).lower()}"; cursor="{cursor_value}"'
        )
    response.headers["Link"] = ", ".join(parts)
