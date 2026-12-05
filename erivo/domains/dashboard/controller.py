"""HTTP-маршрут сводного дашборда."""

from typing import Annotated

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Query

from erivo.domains.dashboard.schemas import DashboardConfigOut, DashboardIn, DashboardOut
from erivo.domains.dashboard.service import DashboardService
from erivo.domains.identity.entities import AuthenticatedUser

router = APIRouter(route_class=DishkaRoute, tags=["dashboard"])


@router.get(
    "/organizations/{org}/dashboards/",
    response_model=list[DashboardConfigOut],
)
async def list_dashboards(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
) -> list[DashboardConfigOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.list_dashboards(user, org)


@router.post(
    "/organizations/{org}/dashboards/",
    status_code=201,
    response_model=DashboardConfigOut,
)
async def create_dashboard(
    org: str,
    body: DashboardIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
) -> DashboardConfigOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.create_dashboard(user, org, body)


@router.put("/organizations/{org}/dashboards/{dashboard_id}/", response_model=DashboardConfigOut)
async def update_dashboard(
    org: str,
    dashboard_id: int,
    body: DashboardIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
) -> DashboardConfigOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.update_dashboard(user, org, dashboard_id, body)


@router.delete("/organizations/{org}/dashboards/{dashboard_id}/", status_code=204)
async def delete_dashboard(
    org: str,
    dashboard_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
) -> None:
    user.require_scope("event:read", "event:write", "event:admin")
    await service.delete_dashboard(user, org, dashboard_id)


@router.get("/organizations/{org}/dashboard/", response_model=DashboardOut)
async def dashboard(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
    project: Annotated[str | None, Query()] = None,
    period: str = "24h",
    include_ingestion: bool = False,
) -> DashboardOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.summary(user, org, project, period, include_ingestion=include_ingestion)
