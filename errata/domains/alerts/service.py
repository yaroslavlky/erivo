"""Алерты, outbox, доставки и частотные правила."""

import logging
from datetime import UTC, datetime, timedelta
from typing import Any, cast

import httpx
from pydash import get as get_setting
from redis.asyncio import Redis

from errata.api.errors import DomainError, not_found
from errata.core.crypto import SecretBox
from errata.core.db import Database
from errata.core.settings import Settings
from errata.domains.alerts.channels import channel
from errata.domains.alerts.models import AlertRule
from errata.domains.alerts.repository import AlertRepository, OutboxEvent
from errata.domains.alerts.schemas import DeliveryOut, RuleIn
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.projects.access import ProjectAccess

logger = logging.getLogger(__name__)


class AlertService:
    def __init__(
        self,
        database: Database,
        redis: Redis,
        settings: Settings,
        http_client: httpx.AsyncClient,
        secrets: SecretBox,
    ) -> None:
        self._database = database
        self._redis = redis
        self._settings = settings
        self._http = http_client
        self._secrets = secrets

    async def list_rules(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
    ) -> list[AlertRule]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            return await AlertRepository(session).list_rules(project.id)

    async def create_rule(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        body: RuleIn,
    ) -> AlertRule:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            return await AlertRepository(session).create_rule(
                project.id,
                rule_values(body, self._secrets),
            )

    async def get_rule(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        rule_id: int,
    ) -> AlertRule:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rule = await AlertRepository(session).get_rule(project.id, rule_id)
            if rule is None:
                raise not_found()
            return rule

    async def update_rule(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        rule_id: int,
        body: RuleIn,
    ) -> AlertRule:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            rule = await AlertRepository(session).update_rule(
                project.id,
                rule_id,
                rule_values(body, self._secrets),
            )
            if rule is None:
                raise not_found()
            return rule

    async def delete_rule(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        rule_id: int,
    ) -> None:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
                write=True,
            )
            await AlertRepository(session).delete_rule(project.id, rule_id)

    async def deliveries(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        limit: int = 100,
    ) -> list[DeliveryOut]:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(
                user,
                organization_ref,
                project_ref,
            )
            rows = await AlertRepository(session).deliveries(project.id, limit)
        return [
            DeliveryOut(
                id=delivery.id,
                rule_id=delivery.rule_id,
                rule_name=rule_name,
                status=delivery.status,
                attempts=delivery.attempts,
                error=delivery.error,
                created_at=delivery.created_at,
                payload=delivery.payload,
            )
            for delivery, rule_name in rows
        ]

    async def test_rule(
        self,
        user: AuthenticatedUser,
        organization_ref: str,
        project_ref: str,
        rule_id: int,
    ) -> None:
        rule = await self.get_rule(user, organization_ref, project_ref, rule_id)
        for action in rule.actions:
            try:
                await channel(
                    self._settings,
                    self._secrets.decrypt_action(action),
                    self._http,
                ).send({"kind": "test", "project_id": rule.project_id, "title": rule.name})
            except Exception as exc:
                raise DomainError(
                    502,
                    "delivery_failed",
                    type(exc).__name__,
                ) from exc

    async def dispatch_outbox(self, task: Any | None = None) -> None:
        async with self._database.transaction() as session:
            repository = AlertRepository(session)
            events = await repository.pending_outbox()
            for event in events:
                await self._dispatch_event(repository, event)
                await repository.mark_outbox_processed(event.id)

        if task is None:
            await self.deliver_pending()
            return

        async with self._database.session() as session:
            pending = await AlertRepository(session).pending_delivery_ids()
        for delivery_id in pending:
            try:
                await task.configure(queueing_lock=f"delivery:{delivery_id}").defer_async(
                    delivery_id=delivery_id
                )
            except Exception as exc:
                if type(exc).__name__ != "AlreadyEnqueued":
                    raise

    async def deliver_pending(self) -> None:
        async with self._database.session() as session:
            pending = await AlertRepository(session).pending_delivery_ids()
        for delivery_id in pending:
            try:
                await self.deliver(delivery_id)
            except Exception:
                logger.exception("alert_delivery_failed", extra={"delivery_id": delivery_id})

    async def _dispatch_event(
        self,
        repository: AlertRepository,
        event: OutboxEvent,
    ) -> None:
        rules = await repository.rules_for(event.project_id, event.kind)
        for rule in rules:
            if event.status == "ignored":
                continue
            if not await self._matches(repository, rule, event):
                continue
            cooldown_key = f"alert:cooldown:{rule.id}:{event.issue_id or 0}"
            if not await self._redis.set(
                cooldown_key,
                "1",
                nx=True,
                ex=rule.cooldown,
            ):
                continue
            title = event.title
            level = event.level
            if event.kind == "metric":
                title = title or f"Metric alert: {rule.name}"
                level = level or "error"
            payload = {
                "id": event.id,
                "project_id": event.project_id,
                "issue_id": event.issue_id,
                "kind": event.kind,
                "title": title,
                "level": level,
            }
            for index, _action in enumerate(rule.actions):
                await repository.insert_delivery(rule.id, event.id, index, payload)

    async def _matches(
        self,
        repository: AlertRepository,
        rule: AlertRule,
        event: OutboxEvent,
    ) -> bool:
        filters = rule.filters
        if filters.get("level") and filters["level"] != event.level:
            return False
        tags = dict(filters.get("tags", {}))
        if filters.get("environment"):
            tags["environment"] = filters["environment"]
        if event.issue_id is None:
            return not tags
        for key, value in tags.items():
            if not await repository.has_tag(event.issue_id, key, value):
                return False
        return True

    async def deliver(self, delivery_id: int) -> None:
        async with self._database.transaction() as session:
            repository = AlertRepository(session)
            record = await repository.lock_delivery(delivery_id)
            if record is None:
                return
            await repository.increment_attempts(delivery_id)

        try:
            action = self._secrets.decrypt_action(record.actions[record.action_index])
            await channel(self._settings, action, self._http).send(record.payload)
        except Exception as exc:
            async with self._database.transaction() as session:
                await AlertRepository(session).mark_failed(
                    delivery_id,
                    type(exc).__name__,
                )
            raise

        async with self._database.transaction() as session:
            await AlertRepository(session).mark_sent(delivery_id)

    async def check_metrics(self) -> None:
        async with self._database.session() as session:
            rules = await AlertRepository(session).metric_rules()
        now = datetime.now(UTC)
        for rule in rules:
            since = now - timedelta(minutes=rule.window_minutes)
            async with self._database.session() as session:
                rows = await AlertRepository(session).metric_transactions(
                    rule.project_id,
                    since,
                )
            if not rows:
                continue
            metric = str(rule.filters.get("metric", "error_rate"))
            value = _metric_value(metric, rows)
            if value is None or value < rule.threshold:
                continue
            key = f"alert:metric:{rule.id}"
            if not await self._redis.set(key, "1", nx=True, ex=max(60, rule.cooldown)):
                continue
            async with self._database.transaction() as session:
                await AlertRepository(session).enqueue_outbox(
                    rule.project_id,
                    None,
                    "metric",
                )

    async def check_frequency(self) -> None:
        async with self._database.session() as session:
            rules = await AlertRepository(session).frequency_rules()

        minute = int(datetime.now(UTC).timestamp() // 60)
        for rule in rules:
            project_wide = get_setting(rule.filters, "scope") == "project"
            if project_wide:
                issue_ids: list[int | None] = [None]
            else:
                active = cast(
                    "set[bytes]",
                    await self._redis.smembers(f"freq:active:{rule.project_id}"),
                )
                issue_ids = [int(value) for value in active]

            for issue_id in issue_ids:
                prefix = (
                    f"freq:project:{rule.project_id}" if project_wide else f"freq:issue:{issue_id}"
                )
                keys = [
                    f"{prefix}:{minute_offset}"
                    for minute_offset in range(
                        minute - rule.window_minutes + 1,
                        minute + 1,
                    )
                ]
                values = cast("list[bytes | None]", await self._redis.mget(keys))
                if sum(int(value or 0) for value in values) < rule.threshold:
                    continue

                trigger_key = f"freq:trigger:{rule.id}:{issue_id or 0}"
                if not await self._redis.set(
                    trigger_key,
                    "1",
                    nx=True,
                    ex=max(60, rule.cooldown),
                ):
                    continue

                async with self._database.transaction() as session:
                    repository = AlertRepository(session)
                    if await repository.issue_not_ignored(issue_id):
                        await repository.enqueue_outbox(
                            rule.project_id,
                            issue_id,
                            "event_frequency",
                        )


def rule_values(body: RuleIn, secrets: SecretBox) -> dict[str, Any]:
    return {
        "name": body.name,
        "kind": body.kind,
        "filters": body.filters,
        "actions": [
            secrets.encrypt_action(action.model_dump(mode="json", exclude_none=True, by_alias=True))
            for action in body.actions
        ],
        "cooldown": body.cooldown,
        "threshold": body.threshold,
        "window_minutes": body.window_minutes,
        "is_active": body.is_active,
    }


def _metric_value(metric: str, rows: list[tuple[int | None, str | None]]) -> float | None:
    if metric == "transactions":
        return float(len(rows))
    if metric == "error_rate":
        errors = sum(1 for _, status in rows if status and status != "ok")
        return errors / len(rows) * 100
    if metric in ("p50_ms", "p95_ms", "p99_ms"):
        durations = [duration for duration, _ in rows if duration is not None]
        if not durations:
            return None
        ratio = {"p50_ms": 0.5, "p95_ms": 0.95, "p99_ms": 0.99}[metric]
        ordered = sorted(durations)
        index = int((len(ordered) - 1) * ratio + 0.5)
        return float(ordered[min(len(ordered) - 1, index)])
    return None
