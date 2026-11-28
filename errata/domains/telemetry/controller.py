"""HTTP-маршруты телеметрии."""

from typing import Annotated
from uuid import UUID

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Query

from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.telemetry.schemas import (
    CheckInOut,
    LogOut,
    MetricPointOut,
    MetricSummaryItemOut,
    ProfileOut,
    ProfileSummaryOut,
    ReplayDetailOut,
    ReplaySummaryOut,
    TraceDetailOut,
    TransactionDetailOut,
    TransactionOut,
    TransactionSummaryOut,
    UptimeMonitorIn,
    UptimeMonitorOut,
    UserReportOut,
)
from errata.domains.telemetry.service import TelemetryService
from errata.domains.telemetry.uptime import UptimeService

router = APIRouter(route_class=DishkaRoute, tags=["telemetry"])


@router.get(
    "/projects/{org}/{project}/transactions/",
    response_model=list[TransactionOut],
)
async def list_transactions(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[TransactionOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.transactions(user, org, project, limit)
    return [TransactionOut.model_validate(row) for row in rows]


@router.get(
    "/projects/{org}/{project}/transactions/summary/",
    response_model=TransactionSummaryOut,
)
async def transaction_summary(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    period: str = "24h",
    release: str | None = None,
    environment: str | None = None,
) -> TransactionSummaryOut:
    user.require_scope("event:read", "event:write", "event:admin")
    result = await service.transaction_summary(
        user,
        org,
        project,
        period,
        release,
        environment,
    )
    return TransactionSummaryOut.model_validate(result)


@router.get(
    "/projects/{org}/{project}/traces/{trace_id}/",
    response_model=TraceDetailOut,
)
async def get_trace(
    org: str,
    project: str,
    trace_id: UUID,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
) -> TraceDetailOut:
    user.require_scope("event:read", "event:write", "event:admin")
    result = await service.trace(user, org, project, trace_id)
    return TraceDetailOut.model_validate(result)


@router.get(
    "/projects/{org}/{project}/transactions/{transaction_id}/",
    response_model=TransactionDetailOut,
)
async def get_transaction(
    org: str,
    project: str,
    transaction_id: UUID,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
) -> TransactionDetailOut:
    user.require_scope("event:read", "event:write", "event:admin")
    row = await service.transaction(user, org, project, transaction_id)
    if row is None:
        from errata.api.errors import not_found

        raise not_found()
    return TransactionDetailOut.model_validate(row)


@router.get(
    "/projects/{org}/{project}/metrics/",
    response_model=list[MetricPointOut],
)
async def list_metrics(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    period: str = "24h",
    name: str | None = None,
    limit: Annotated[int, Query(ge=1, le=2000)] = 500,
) -> list[MetricPointOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.metrics(user, org, project, period, name, limit)


@router.get(
    "/projects/{org}/{project}/metrics/summary/",
    response_model=list[MetricSummaryItemOut],
)
async def metric_summary(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    period: str = "24h",
) -> list[MetricSummaryItemOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.metric_summary(user, org, project, period)


@router.get(
    "/projects/{org}/{project}/replays/",
    response_model=list[ReplaySummaryOut],
)
async def list_replays(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ReplaySummaryOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.replays(user, org, project, limit)


@router.get(
    "/projects/{org}/{project}/replays/{replay_id}/",
    response_model=ReplayDetailOut,
)
async def get_replay(
    org: str,
    project: str,
    replay_id: UUID,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
) -> ReplayDetailOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.replay(user, org, project, replay_id)


@router.get(
    "/projects/{org}/{project}/profiles/",
    response_model=list[ProfileSummaryOut],
)
async def list_profiles(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ProfileSummaryOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.profiles(user, org, project, limit)


@router.get(
    "/projects/{org}/{project}/profiles/{profile_id}/",
    response_model=ProfileOut,
)
async def get_profile(
    org: str,
    project: str,
    profile_id: UUID,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
) -> ProfileOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.profile(user, org, project, profile_id)


@router.get(
    "/projects/{org}/{project}/uptime-monitors/",
    response_model=list[UptimeMonitorOut],
)
async def list_uptime_monitors(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[UptimeService],
) -> list[UptimeMonitorOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.list(user, org, project)


@router.post(
    "/projects/{org}/{project}/uptime-monitors/",
    status_code=201,
    response_model=UptimeMonitorOut,
)
async def create_uptime_monitor(
    org: str,
    project: str,
    body: UptimeMonitorIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[UptimeService],
) -> UptimeMonitorOut:
    user.require_scope("project:write", "project:admin", "event:admin")
    return await service.create(user, org, project, body)


@router.delete(
    "/projects/{org}/{project}/uptime-monitors/{monitor_id}/",
    status_code=204,
)
async def delete_uptime_monitor(
    org: str,
    project: str,
    monitor_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[UptimeService],
) -> None:
    user.require_scope("project:write", "project:admin", "event:admin")
    await service.delete(user, org, project, monitor_id)


@router.get("/organizations/{org}/logs/", response_model=list[LogOut])
async def organization_logs(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    level: str | None = None,
    query: Annotated[str | None, Query(max_length=200)] = None,
    period: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[LogOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.logs(user, org, None, level, limit, query, period)
    return [LogOut.model_validate(row) for row in rows]


@router.get("/projects/{org}/{project}/logs/", response_model=list[LogOut])
async def project_logs(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    level: str | None = None,
    query: Annotated[str | None, Query(max_length=200)] = None,
    period: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[LogOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.logs(user, org, project, level, limit, query, period)
    return [LogOut.model_validate(row) for row in rows]


@router.get("/organizations/{org}/monitors/", response_model=list[CheckInOut])
async def list_check_ins(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[CheckInOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.check_ins(user, org, None, limit)
    return [CheckInOut.model_validate(row) for row in rows]


@router.get(
    "/organizations/{org}/monitors/{monitor_slug}/checks/",
    response_model=list[CheckInOut],
)
async def monitor_checks(
    org: str,
    monitor_slug: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[CheckInOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.check_ins(user, org, monitor_slug, limit)
    return [CheckInOut.model_validate(row) for row in rows]


@router.get(
    "/issues/{issue_id}/user-reports/",
    response_model=list[UserReportOut],
)
@router.get(
    "/organizations/{org}/issues/{issue_id}/user-reports/",
    response_model=list[UserReportOut],
)
async def user_reports(
    issue_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    org: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[UserReportOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.user_reports(user, issue_id, org, limit)
    return [UserReportOut.model_validate(row) for row in rows]
