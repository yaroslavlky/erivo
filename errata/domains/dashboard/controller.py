"""HTTP-маршрут сводного дашборда."""

from typing import Annotated

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Query

from errata.domains.dashboard.schemas import DashboardOut
from errata.domains.dashboard.service import DashboardService
from errata.domains.identity.entities import AuthenticatedUser

router = APIRouter(route_class=DishkaRoute, tags=["dashboard"])


@router.get("/organizations/{org}/dashboard/", response_model=DashboardOut)
async def dashboard(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[DashboardService],
    project: Annotated[str | None, Query()] = None,
    period: str = "24h",
) -> DashboardOut:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.summary(user, org, project, period)
