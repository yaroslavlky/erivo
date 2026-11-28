"""Сборка зависимостей и жизненный цикл процесса."""

import asyncio
import logging
import os
import socket
from collections.abc import AsyncIterator, Coroutine
from contextlib import asynccontextmanager
from typing import Any
from uuid import uuid4

import httpx
from dishka import AsyncContainer, Provider, Scope, from_context, make_async_container, provide
from dishka.integrations.fastapi import FastapiProvider
from fastapi import Request
from redis.asyncio import Redis

from errata.api.errors import DomainError
from errata.api.live import LiveService
from errata.core.crypto import SecretBox
from errata.core.db import Database
from errata.core.settings import Settings
from errata.core.valkey import create_valkey
from errata.domains.alerts.service import AlertService
from errata.domains.dashboard.service import DashboardService
from errata.domains.events.partitions import PartitionManager
from errata.domains.events.service import EventService
from errata.domains.events.storage import FileStorage, LocalStorage, S3Storage
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.identity.service import IdentityService
from errata.domains.ingest.auth import ProjectKeyCache
from errata.domains.ingest.buffer import EventBuffer, ValkeyStreamBuffer
from errata.domains.ingest.controller import IngestController
from errata.domains.ingest.limits import RateLimiter
from errata.domains.ingest.service import IngestService
from errata.domains.issues.service import IssueService
from errata.domains.organizations.service import OrganizationService
from errata.domains.outcomes.service import OutcomeService
from errata.domains.pipeline.service import IngestPipelineService
from errata.domains.pipeline.symbolication import Symbolicator
from errata.domains.projects.service import ProjectKeyLoader, ProjectService
from errata.domains.projects.vcs import VcsService
from errata.domains.releases.native import NativeSymbolicationService
from errata.domains.releases.service import ReleaseService
from errata.domains.telemetry.service import TelemetryService
from errata.domains.telemetry.uptime import UptimeService
from errata.tasks.jobs import create_jobs, outbox_loop

logger = logging.getLogger(__name__)


class TaskSupervisor:
    def __init__(self) -> None:
        self._tasks: list[asyncio.Task[None]] = []

    def start(self, coroutine: Coroutine[Any, Any, None], name: str) -> None:
        self._tasks.append(asyncio.create_task(coroutine, name=name))

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        results = await asyncio.gather(*self._tasks, return_exceptions=True)
        for result in results:
            if isinstance(result, Exception) and not isinstance(
                result,
                asyncio.CancelledError,
            ):
                logger.error(
                    "background_task_failed",
                    exc_info=(type(result), result, result.__traceback__),
                )


class AppProvider(Provider):
    scope = Scope.APP

    settings = from_context(provides=Settings)

    @provide
    async def database(self, settings: Settings) -> AsyncIterator[Database]:
        database = Database(settings)
        if settings.lite:
            await database.create_schema()
        await database.require_duckdb()
        yield database
        await database.dispose()

    @provide
    async def redis(self, settings: Settings) -> AsyncIterator[Redis]:
        redis = create_valkey(settings.VALKEY_URL)
        yield redis
        await redis.aclose()

    @provide
    def storage(self, settings: Settings) -> FileStorage:
        if settings.FILE_STORAGE == "local":
            return LocalStorage(settings.FILE_STORAGE_PATH)
        return S3Storage(settings)

    @provide
    async def buffer(self, redis: Redis, settings: Settings) -> AsyncIterator[EventBuffer]:
        consumer = f"{socket.gethostname()}-{os.getpid()}-{uuid4().hex}"
        buffer = ValkeyStreamBuffer(
            redis,
            consumer,
            settings.INGEST_BUFFER_HIGH_WATERMARK,
        )
        await buffer.initialize()
        yield buffer

    @provide
    def project_key_loader(self, database: Database) -> ProjectKeyLoader:
        return ProjectKeyLoader(database)

    @provide
    def key_cache(self, loader: ProjectKeyLoader) -> ProjectKeyCache:
        return ProjectKeyCache(loader)

    @provide
    def rate_limiter(self, redis: Redis) -> RateLimiter:
        return RateLimiter(redis)

    @provide
    def identity(self, database: Database, redis: Redis, settings: Settings) -> IdentityService:
        return IdentityService(database, redis, settings)

    @provide
    def organizations(self, database: Database) -> OrganizationService:
        return OrganizationService(database)

    @provide
    def vcs(self, http_client: httpx.AsyncClient) -> VcsService:
        return VcsService(http_client)

    @provide
    def projects(
        self,
        database: Database,
        redis: Redis,
        key_cache: ProjectKeyCache,
        vcs: VcsService,
    ) -> ProjectService:
        return ProjectService(database, redis, key_cache, vcs)

    @provide
    def issues(self, database: Database, redis: Redis) -> IssueService:
        return IssueService(database, redis)

    @provide
    def dashboard(self, database: Database) -> DashboardService:
        return DashboardService(database)

    @provide
    def events(self, database: Database) -> EventService:
        return EventService(database)

    @provide
    def outcomes(self, database: Database, redis: Redis) -> OutcomeService:
        return OutcomeService(database, redis)

    @provide
    def telemetry(self, database: Database) -> TelemetryService:
        return TelemetryService(database)

    @provide
    def uptime(
        self,
        database: Database,
        http_client: httpx.AsyncClient,
        settings: Settings,
    ) -> UptimeService:
        return UptimeService(database, http_client, settings)

    @provide
    def native_symbolication(
        self,
        database: Database,
        storage: FileStorage,
    ) -> NativeSymbolicationService:
        return NativeSymbolicationService(database, storage)

    @provide
    def symbolicator(
        self,
        database: Database,
        storage: FileStorage,
        settings: Settings,
    ) -> Symbolicator:
        return Symbolicator(database, storage, settings)

    @provide
    def pipeline(
        self,
        database: Database,
        buffer: EventBuffer,
        storage: FileStorage,
        symbolicator: Symbolicator,
        redis: Redis,
        settings: Settings,
    ) -> IngestPipelineService:
        return IngestPipelineService(
            database,
            buffer,
            storage,
            symbolicator,
            redis,
            settings,
        )

    @provide
    def releases(
        self,
        database: Database,
        storage: FileStorage,
    ) -> ReleaseService:
        return ReleaseService(database, storage)

    @provide
    async def http_client(self) -> AsyncIterator[httpx.AsyncClient]:
        client = httpx.AsyncClient(timeout=10, follow_redirects=False)
        yield client
        await client.aclose()

    @provide
    def secrets(self, settings: Settings) -> SecretBox:
        return SecretBox(settings.SECRET_KEY)

    @provide
    def alerts(
        self,
        database: Database,
        redis: Redis,
        settings: Settings,
        http_client: httpx.AsyncClient,
        secrets: SecretBox,
    ) -> AlertService:
        return AlertService(database, redis, settings, http_client, secrets)

    @provide
    def partitions(self, database: Database, settings: Settings) -> PartitionManager:
        return PartitionManager(database, settings)

    @provide
    def live(self, redis: Redis, key_cache: ProjectKeyCache) -> LiveService:
        return LiveService(redis, key_cache)

    @provide
    def ingest(
        self,
        key_cache: ProjectKeyCache,
        rate_limiter: RateLimiter,
        buffer: EventBuffer,
        outcomes: OutcomeService,
    ) -> IngestService:
        return IngestService(key_cache, rate_limiter, buffer, outcomes)

    @provide
    def ingest_controller(
        self,
        settings: Settings,
        service: IngestService,
    ) -> IngestController:
        return IngestController(settings, service)

    @provide
    def supervisor(self) -> TaskSupervisor:
        return TaskSupervisor()


class RequestProvider(Provider):
    scope = Scope.REQUEST

    @provide
    async def current_user(
        self,
        request: Request,
        identity: IdentityService,
    ) -> AuthenticatedUser:
        header = request.headers.get("authorization", "")
        if not header.lower().startswith("bearer "):
            raise DomainError(401, "unauthorized", "Bearer token required")
        return await identity.authenticate(header[7:].strip())


def create_container(settings: Settings) -> AsyncContainer:
    return make_async_container(
        AppProvider(),
        RequestProvider(),
        FastapiProvider(),
        context={Settings: settings},
    )


async def lite_maintenance(
    alerts: AlertService,
    uptime: UptimeService,
    outcomes: OutcomeService,
    issues: IssueService,
    partitions: PartitionManager,
    stop: asyncio.Event,
) -> None:
    while not stop.is_set():
        try:
            await outcomes.drain()
            await alerts.dispatch_outbox()
            await alerts.check_frequency()
            await alerts.check_metrics()
            await uptime.check_due()
            await issues.refresh_user_counts()
            await partitions.cleanup()
        except Exception:
            logger.exception("lite_maintenance_failed")
        try:
            async with asyncio.timeout(10):
                await stop.wait()
        except TimeoutError:
            pass


@asynccontextmanager
async def running(container: AsyncContainer) -> AsyncIterator[AsyncContainer]:
    settings = await container.get(Settings)
    lite = settings.lite
    supervisor = await container.get(TaskSupervisor)
    stop = asyncio.Event()
    jobs = None
    deliver_task = None
    outcomes: OutcomeService | None = None

    try:
        await container.get(EventBuffer)
        role = settings.SERVER_ROLE

        if role in ("api", "all"):
            outcomes = await container.get(OutcomeService)
            live = await container.get(LiveService)
            supervisor.start(live.run(stop), "pubsub")
            supervisor.start(outcomes.flush_loop(stop), "outcomes-flush")

        if role in ("worker", "beat", "all") and not lite:
            jobs, deliver_task = await create_jobs(container, role in ("beat", "all"))
            await jobs.open_async()
            queues = (
                ["notifications", "maintenance"]
                if role == "all"
                else ["maintenance"]
                if role == "beat"
                else ["notifications"]
            )
            supervisor.start(
                jobs.run_worker_async(
                    queues=queues,
                    concurrency=3,
                    install_signal_handlers=False,
                ),
                "procrastinate",
            )

        if role in ("worker", "all"):
            pipeline = await container.get(IngestPipelineService)
            outcomes = await container.get(OutcomeService)
            supervisor.start(pipeline.run(stop), "pipeline")
            if deliver_task is not None:
                supervisor.start(
                    outbox_loop(container, deliver_task, stop),
                    "outbox",
                )

        if lite and role in ("api", "all"):
            supervisor.start(
                lite_maintenance(
                    await container.get(AlertService),
                    await container.get(UptimeService),
                    outcomes or await container.get(OutcomeService),
                    await container.get(IssueService),
                    await container.get(PartitionManager),
                    stop,
                ),
                "lite-maintenance",
            )

        yield container
    finally:
        stop.set()
        await supervisor.stop()
        if outcomes is not None:
            try:
                await outcomes.flush()
            except Exception:
                logger.exception("final_outcomes_flush_failed")
        if jobs is not None:
            await jobs.close_async()
        await container.close()
