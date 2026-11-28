"""Procrastinate: задачи, периодика и ретраи доставок."""

import asyncio
import logging
from typing import Any

from dishka import AsyncContainer
from procrastinate import App, PsycopgConnector, RetryStrategy
from sqlalchemy.engine import make_url

from errata.core.settings import Settings
from errata.domains.alerts.service import AlertService
from errata.domains.events.partitions import PartitionManager
from errata.domains.issues.service import IssueService
from errata.domains.outcomes.service import OutcomeService
from errata.domains.telemetry.uptime import UptimeService

logger = logging.getLogger(__name__)


async def create_jobs(
    container: AsyncContainer,
    periodic: bool,
) -> tuple[Any, Any]:
    settings = await container.get(Settings)
    conninfo = (
        make_url(settings.DATABASE_URL)
        .set(drivername="postgresql")
        .render_as_string(hide_password=False)
    )
    app = App(
        connector=PsycopgConnector(
            conninfo=conninfo,
            min_size=1,
            max_size=3,
        )
    )

    @app.task(
        name="alerts.deliver",
        queue="notifications",
        retry=RetryStrategy(max_attempts=5, exponential_wait=2),
    )
    async def deliver_task(delivery_id: int) -> None:
        service = await container.get(AlertService)
        await service.deliver(delivery_id)

    @app.task(name="maintenance.partitions", queue="maintenance")
    async def partitions(timestamp: int = 0) -> None:
        manager = await container.get(PartitionManager)
        await manager.maintain()

    @app.task(name="maintenance.retention", queue="maintenance")
    async def retention(timestamp: int = 0) -> None:
        manager = await container.get(PartitionManager)
        await manager.cleanup()

    @app.task(name="issues.user_counts", queue="maintenance")
    async def user_counts(timestamp: int = 0) -> None:
        service = await container.get(IssueService)
        await service.refresh_user_counts()

    @app.task(name="alerts.frequency", queue="maintenance")
    async def frequency(timestamp: int = 0) -> None:
        service = await container.get(AlertService)
        await service.check_frequency()

    @app.task(name="alerts.metrics", queue="maintenance")
    async def metrics(timestamp: int = 0) -> None:
        service = await container.get(AlertService)
        await service.check_metrics()

    @app.task(name="monitors.check", queue="maintenance")
    async def monitors(timestamp: int = 0) -> None:
        service = await container.get(UptimeService)
        await service.check_due()

    if periodic:
        app.periodic(cron="0 * * * *")(partitions)
        app.periodic(cron="*/5 * * * *")(retention)
        app.periodic(cron="* * * * *")(user_counts)
        app.periodic(cron="* * * * *")(frequency)
        app.periodic(cron="* * * * *")(metrics)
        app.periodic(cron="* * * * *")(monitors)

    return app, deliver_task


async def outbox_loop(
    container: AsyncContainer,
    task: Any,
    stop: asyncio.Event,
) -> None:
    alerts = await container.get(AlertService)
    outcomes = await container.get(OutcomeService)
    while not stop.is_set():
        try:
            await alerts.dispatch_outbox(task)
            await outcomes.drain()
        except Exception:
            logger.exception("outbox_cycle_failed")
        try:
            async with asyncio.timeout(5):
                await stop.wait()
        except TimeoutError:
            pass
