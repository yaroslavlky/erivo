"""HTTP-маршруты идентичности."""

from dishka.integrations.fastapi import DishkaRoute, FromDishka
from fastapi import APIRouter, Request

from errata.api.errors import forbidden
from errata.core.settings import Settings
from errata.domains.identity.entities import AuthenticatedUser
from errata.domains.identity.schemas import (
    Credentials,
    IssuedTokenOut,
    MeOut,
    TokenInput,
    TokenOut,
)
from errata.domains.identity.service import IdentityService

router = APIRouter(route_class=DishkaRoute, tags=["identity"])


@router.post("/auth/login/", response_model=IssuedTokenOut)
async def login(
    body: Credentials,
    request: Request,
    service: FromDishka[IdentityService],
) -> IssuedTokenOut:
    ip = request.client.host if request.client else ""
    token = await service.login(body.email, body.password, ip)
    return IssuedTokenOut(
        id=token.id,
        name=token.name,
        scopes=token.scopes,
        token=token.token,
    )


@router.post("/auth/register/", status_code=201, response_model=MeOut)
async def register(
    body: Credentials,
    settings: FromDishka[Settings],
    service: FromDishka[IdentityService],
) -> MeOut:
    if not settings.ENABLE_USER_REGISTRATION:
        raise forbidden()
    user = await service.create_user(body.email, body.password)
    return MeOut(
        id=user.id,
        email=user.email,
        is_superuser=user.is_superuser,
        scopes=["*"],
    )


@router.get("/auth/me/", response_model=MeOut)
async def me(user: FromDishka[AuthenticatedUser]) -> MeOut:
    return MeOut(
        id=user.id,
        email=user.email,
        is_superuser=user.is_superuser,
        scopes=user.scopes,
    )


@router.post("/auth/logout/", status_code=204)
async def logout(
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[IdentityService],
) -> None:
    await service.logout(user)


@router.get("/auth/tokens/", response_model=list[TokenOut])
async def list_tokens(
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[IdentityService],
) -> list[TokenOut]:
    user.require_scope("*")
    tokens = await service.list_tokens(user)
    return [TokenOut.model_validate(token, from_attributes=True) for token in tokens]


@router.post("/auth/tokens/", status_code=201, response_model=IssuedTokenOut)
async def create_token(
    body: TokenInput,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[IdentityService],
) -> IssuedTokenOut:
    user.require_scope("*")
    token = await service.issue_token(user.id, body.name, body.scopes)
    return IssuedTokenOut(
        id=token.id,
        name=token.name,
        scopes=token.scopes,
        token=token.token,
    )


@router.delete("/auth/tokens/{token_id}/", status_code=204)
async def revoke_token(
    token_id: int,
    user: FromDishka[AuthenticatedUser],
    service: FromDishka[IdentityService],
) -> None:
    user.require_scope("*")
    await service.revoke_token(user, token_id)
