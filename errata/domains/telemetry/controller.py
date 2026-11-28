"""HTTP-маршруты телеметрии."""

from typing import Annotated
from uuid import UUID

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Query

from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.telemetry.schemas import (
    CheckInOut,
    LogOut,
    TransactionDetailOut,
    TransactionOut,
    UserReportOut,
)
from errata.domains.telemetry.service import TelemetryService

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


@router.get("/organizations/{org}/logs/", response_model=list[LogOut])
async def organization_logs(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    level: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[LogOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.logs(user, org, None, level, limit)
    return [LogOut.model_validate(row) for row in rows]


@router.get("/projects/{org}/{project}/logs/", response_model=list[LogOut])
async def project_logs(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[TelemetryService],
    level: str | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> list[LogOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    rows = await service.logs(user, org, project, level, limit)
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
