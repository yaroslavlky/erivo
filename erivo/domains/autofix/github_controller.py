from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Request, Response

from erivo.domains.autofix.github_connection import GitHubConnection
from erivo.domains.autofix.github_schemas import (
    GitHubAuthorizeIn,
    GitHubAuthorizeOut,
    GitHubConnectIn,
    GitHubManifestIn,
    GitHubManifestOut,
)
from erivo.domains.identity.entities import AuthenticatedUser

router = APIRouter(route_class=DishkaRoute, tags=["autofix"])
PATH = "/projects/{org}/{project}/autofix/github/"


@router.post(PATH + "manifest/")
async def github_manifest(
    org: str,
    project: str,
    body: GitHubManifestIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[GitHubConnection],
    request: Request,
    response: Response,
) -> GitHubManifestOut:
    user.require_scope("project:write", "project:admin")
    response.headers["Cache-Control"] = "no-store"
    return await service.manifest(user, org, project, body, str(request.base_url).rstrip("/"))


@router.post(PATH + "register/")
async def register_github(
    org: str,
    project: str,
    body: GitHubConnectIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[GitHubConnection],
    response: Response,
) -> GitHubAuthorizeOut:
    user.require_scope("project:write", "project:admin")
    response.headers["Cache-Control"] = "no-store"
    return GitHubAuthorizeOut(url=await service.register(user, org, project, body))


@router.post(PATH + "authorize/")
async def authorize_github(
    org: str,
    project: str,
    body: GitHubAuthorizeIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[GitHubConnection],
    response: Response,
) -> GitHubAuthorizeOut:
    user.require_scope("project:write", "project:admin")
    response.headers["Cache-Control"] = "no-store"
    return GitHubAuthorizeOut(url=await service.authorize(user, org, project, body.repository))


@router.post(PATH + "connect/", status_code=204)
async def connect_github(
    org: str,
    project: str,
    body: GitHubConnectIn,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[GitHubConnection],
) -> None:
    user.require_scope("project:write", "project:admin")
    await service.connect(user, org, project, body)


@router.delete(PATH, status_code=204)
async def disconnect_github(
    org: str,
    project: str,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[GitHubConnection],
) -> None:
    user.require_scope("project:write", "project:admin")
    await service.disconnect(user, org, project)
