"""HTTP-маршруты статистики проектов и организаций."""

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter

from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.outcomes.schemas import OutcomeOut
from errata.domains.outcomes.service import OutcomeService

router = APIRouter(route_class=DishkaRoute, tags=["statistics"])


@router.get("/organizations/{org}/stats/", response_model=list[OutcomeOut])
@router.get("/organizations/{org}/stats_v2/", response_model=list[OutcomeOut])
async def organization_stats(
    org: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[OutcomeService],
) -> list[OutcomeOut]:
    user.require_scope("org:read", "event:read", "event:admin")
    rows = await service.organization_stats(user, org)
    return [
        OutcomeOut(
            bucket=bucket,
            category=category,
            outcome=outcome,
            reason=reason,
            count=count,
        )
        for bucket, category, outcome, reason, count in rows
    ]


@router.get("/projects/{org}/{project}/stats/", response_model=list[OutcomeOut])
async def project_stats(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[OutcomeService],
) -> list[OutcomeOut]:
    user.require_scope("project:read", "event:read", "event:admin")
    rows = await service.project_stats(user, org, project)
    return [OutcomeOut.model_validate(row) for row in rows]
