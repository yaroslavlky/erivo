"""HTTP-маршруты сохранённых событий."""

from typing import Annotated, Any
from uuid import UUID

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Query

from errata.domains.events.schemas import EventOut
from errata.domains.events.service import EventService
from errata.domains.identity.entities import AuthenticatedUser

router = APIRouter(route_class=DishkaRoute, tags=["events"])


@router.get("/issues/{issue_id}/events/", response_model=list[EventOut])
@router.get(
    "/organizations/{org}/issues/{issue_id}/events/",
    response_model=list[EventOut],
)
async def list_issue_events(
    issue_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[EventService],
    org: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[EventOut]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.list_for_issue(user, issue_id, org, limit)


@router.get("/issues/{issue_id}/events/{event_id}/", response_model=dict[str, Any])
@router.get(
    "/organizations/{org}/issues/{issue_id}/events/{event_id}/",
    response_model=dict[str, Any],
)
async def get_issue_event(
    issue_id: int,
    event_id: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[EventService],
    org: str | None = None,
) -> dict[str, Any]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.issue_event(user, issue_id, event_id, org)


@router.get(
    "/projects/{org}/{project}/events/{event_id}/",
    response_model=dict[str, Any],
)
async def get_project_event(
    org: str,
    project: str,
    event_id: UUID,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[EventService],
) -> dict[str, Any]:
    user.require_scope("event:read", "event:write", "event:admin")
    return await service.project_event(user, org, project, event_id)
