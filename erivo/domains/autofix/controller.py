from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Response
from fastapi.responses import StreamingResponse

from erivo.domains.autofix import model_client
from erivo.domains.autofix.schemas import (
    AutoFixHistoryOut,
    AutoFixRunOut,
    AutoFixSettingsIn,
    AutoFixSettingsOut,
    ModelDiscoveryIn,
)
from erivo.domains.autofix.settings import AutoFixSettingsService
from erivo.domains.identity.entities import AuthenticatedUser

router = APIRouter(route_class=DishkaRoute, tags=["autofix"])


@router.post("/projects/{org}/{project}/agent/chatgpt/", response_class=StreamingResponse)
async def sign_in_chatgpt(
    org: str,
    project: str,
    version: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> StreamingResponse:
    user.require_scope("project:write", "project:admin")
    stream = await service.sign_in(user, org, project, version)
    return StreamingResponse(
        stream,
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.post("/projects/{org}/{project}/agent/models/")
async def agent_models(
    org: str,
    project: str,
    body: ModelDiscoveryIn,
    response: Response,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> list[str]:
    user.require_scope("project:write", "project:admin")
    settings = await service.get(user, org, project)
    response.headers["Cache-Control"] = "no-store"
    return await model_client.discover(body, settings.compatible_url)


@router.get("/projects/{org}/{project}/autofix/")
async def autofix_settings(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> AutoFixSettingsOut:
    user.require_scope("project:read", "project:write", "project:admin")
    return await service.get(user, org, project)


@router.put("/projects/{org}/{project}/autofix/")
async def update_autofix_settings(
    org: str,
    project: str,
    body: AutoFixSettingsIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> AutoFixSettingsOut:
    user.require_scope("project:write", "project:admin")
    return await service.update(user, org, project, body)


@router.get("/issues/{issue_id}/autofix/")
async def autofix_history(
    response: Response,
    issue_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> AutoFixHistoryOut:
    user.require_scope("event:read", "event:write", "event:admin")
    response.headers["Cache-Control"] = "no-store"
    return await service.history(user, issue_id)


@router.post("/issues/{issue_id}/autofix/")
async def start_autofix(
    issue_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[AutoFixSettingsService],
) -> AutoFixRunOut:
    user.require_scope("event:write", "event:admin")
    return await service.start(user, issue_id)
