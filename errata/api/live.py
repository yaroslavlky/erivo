"""SSE и общий Pub/Sub fanout на процесс."""

import asyncio
import logging
from collections import defaultdict
from collections.abc import AsyncIterator
from typing import Any, cast

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Request
from redis.asyncio import Redis
from starlette.responses import StreamingResponse

from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.ingest.auth import ProjectKeyCache
from errata.domains.organizations.service import OrganizationService

logger = logging.getLogger(__name__)


class LiveService:
    def __init__(self, redis: Redis, key_cache: ProjectKeyCache) -> None:
        self._redis = redis
        self._key_cache = key_cache
        self._subscribers: defaultdict[int, set[asyncio.Queue[bytes]]] = defaultdict(set)

    async def run(self, stop: asyncio.Event) -> None:
        while not stop.is_set():
            try:
                async with self._redis.pubsub() as pubsub:
                    await pubsub.subscribe("project:invalidate")
                    await pubsub.psubscribe("live:*")
                    while not stop.is_set():
                        message = await pubsub.get_message(
                            ignore_subscribe_messages=True,
                            timeout=1,
                        )
                        if not message:
                            continue
                        self._handle(message)
            except Exception:
                logger.exception("pubsub_failed")
                await asyncio.sleep(1)

    def _handle(self, message: dict[str, Any]) -> None:
        channel = cast("bytes", message["channel"]).decode()
        data = cast("bytes", message["data"])
        if channel == "project:invalidate":
            self._key_cache.invalidate(int(data))
            return
        organization_id = int(channel.split(":")[1])
        for queue in tuple(self._subscribers[organization_id]):
            if queue.full():
                queue.get_nowait()
            queue.put_nowait(data)

    def subscribe(self, organization_id: int) -> asyncio.Queue[bytes]:
        queue: asyncio.Queue[bytes] = asyncio.Queue(maxsize=100)
        self._subscribers[organization_id].add(queue)
        return queue

    def unsubscribe(self, organization_id: int, queue: asyncio.Queue[bytes]) -> None:
        self._subscribers[organization_id].discard(queue)


router = APIRouter(route_class=DishkaRoute, tags=["live"])


@router.get("/api/stream/{org}/")
async def stream(
    org: str,
    request: Request,
    user: FromDishka[AuthenticatedUser],
    live: FromDishka[LiveService],
    organizations: FromDishka[OrganizationService],
) -> StreamingResponse:
    user.require_scope("event:read", "event:write", "event:admin")
    access = await organizations.get(user, org)
    organization_id = access.organization.id
    queue = live.subscribe(organization_id)

    async def generate() -> AsyncIterator[bytes]:
        try:
            yield b": connected\n\n"
            while not await request.is_disconnected():
                try:
                    async with asyncio.timeout(15):
                        data = await queue.get()
                    yield b"event: batch\ndata: " + data + b"\n\n"
                except TimeoutError:
                    yield b": heartbeat\n\n"
        finally:
            live.unsubscribe(organization_id, queue)

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
