"""Идентичность Bearer, контейнер и сессии на запрос."""
from typing import Annotated
from fastapi import Depends, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from errata.api.errors import DomainError
from errata.domains.identity.service import authenticate

def container(request: Request): return request.app.state.container
Container=Annotated[object,Depends(container)]
bearer=HTTPBearer(auto_error=False)
async def current_user(request: Request,credentials: Annotated[HTTPAuthorizationCredentials|None,Depends(bearer)]):
    if not credentials: raise DomainError(401,'unauthorized','Bearer token required')
    return await authenticate(container(request),credentials.credentials)
CurrentUser=Annotated[dict,Depends(current_user)]
