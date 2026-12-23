"""Bounded, credential-scoped transport for the AutoFix GitHub App."""

import asyncio
import re
import time
from typing import Any, Self, cast

import httpx
import jwt
import orjson
from pydantic import BaseModel, ConfigDict, Field

from erivo.domains.suspects.provider import Repository

type Object = dict[str, Any]
MAX_RESPONSE = 4 * 1024 * 1024
API_URL = "https://api.github.com"


class GitHubError(Exception):
    def __init__(self, reason: str, retryable: bool = False) -> None:
        self.reason = reason
        self.retryable = retryable
        super().__init__(reason)


def obj(value: object) -> Object:
    if not isinstance(value, dict):
        raise GitHubError("github_invalid_response")
    return cast(Object, value)


def rows(value: object) -> list[Object]:
    if not isinstance(value, list):
        raise GitHubError("github_invalid_response")
    return [obj(item) for item in cast(list[object], value)]


def sha(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch("[a-f0-9]{40}", value):
        raise GitHubError("github_invalid_sha")
    return value


def _app_jwt(app_id: int, key: str) -> str:
    if app_id <= 0 or not key:
        raise GitHubError("github_app_unconfigured")
    now = int(time.time())
    try:
        return jwt.encode(
            {"iat": now - 60, "exp": now + 540, "iss": str(app_id)},
            key.replace("\\n", "\n"),
            algorithm="RS256",
        )
    except (jwt.PyJWTError, ValueError, TypeError):
        raise GitHubError("github_app_invalid_key") from None


async def _read(response: httpx.Response, missing_ok: bool) -> object:
    status = response.status_code
    if missing_ok and status == 404:
        return None
    if not response.is_success:
        limited = status == 403 and (
            response.headers.get("x-ratelimit-remaining") == "0"
            or "retry-after" in response.headers
        )
        raise GitHubError(f"github_http_{status}", status >= 500 or status in (408, 429) or limited)
    if response.headers.get("content-encoding", "identity").lower() != "identity":
        raise GitHubError("github_invalid_encoding")
    data = bytearray()
    async for chunk in response.aiter_bytes():
        if len(data) + len(chunk) > MAX_RESPONSE:
            raise GitHubError("github_oversize")
        data.extend(chunk)
    try:
        result: object = orjson.loads(data)
    except ValueError:
        raise GitHubError("github_invalid_response") from None
    if result is None:
        raise GitHubError("github_invalid_response")
    return result


class GitHubAPI:
    def __init__(self, client: httpx.AsyncClient, repo: Repository, token: str) -> None:
        self._client = client
        self.repo = repo
        self._token = token

    @classmethod
    async def connect(
        cls,
        client: httpx.AsyncClient,
        repo: Repository,
        binding: tuple[int, int],
        app_id: int,
        private_key: str,
        *,
        write: bool,
    ) -> Self:
        installation_id, repo_id = binding
        if installation_id < 1 or repo_id < 1:
            raise GitHubError("github_unbound")
        signed = await asyncio.to_thread(_app_jwt, app_id, private_key)
        permissions = (
            {"contents": "write", "pull_requests": "write"} if write else {"contents": "read"}
        )
        token_url = f"{API_URL}/app/installations/{installation_id}/access_tokens"
        data = await _request(
            client, signed, token_url, {"repository_ids": [repo_id], "permissions": permissions}
        )
        token = obj(data).get("token")
        if (
            not isinstance(token, str)
            or not token
            or not token.isascii()
            or not token.isprintable()
        ):
            raise GitHubError("github_invalid_response")
        api = cls(client, repo, token)
        result = obj(await api.get(""))
        if result.get("id") != repo_id or str(result.get("full_name")).lower() != repo.path.lower():
            raise GitHubError("github_repository_mismatch")
        return api

    async def get(
        self, path: str, *, params: dict[str, str] | None = None, missing_ok: bool = False
    ) -> object:
        return await _request(
            self._client, self._token, self.repo.api + path, None, params, missing_ok
        )

    async def post(self, path: str, body: Object) -> Object:
        return obj(await _request(self._client, self._token, self.repo.api + path, body))


async def _request(
    client: httpx.AsyncClient,
    token: str | None,
    url: str,
    body: Object | None,
    params: dict[str, str] | None = None,
    missing_ok: bool = False,
) -> object:
    # Construct the request directly to avoid cookies, redirects and client-wide auth.
    request = httpx.Request(
        "POST" if body is not None else "GET",
        url,
        headers={
            "Accept": "application/vnd.github+json" if token else "application/json",
            "Accept-Encoding": "identity",
            "User-Agent": "Erivo-AutoFix",
        },
        json=body,
        params=params,
    )
    if token:
        request.headers["Authorization"] = f"Bearer {token}"
    try:
        async with asyncio.timeout(15):
            response = await client.send(request, stream=True, auth=None, follow_redirects=False)
            try:
                return await _read(response, missing_ok)
            finally:
                await response.aclose()
    except (httpx.HTTPError, TimeoutError):
        raise GitHubError("github_unavailable", retryable=True) from None


class AppCredentials(BaseModel):
    model_config = ConfigDict(hide_input_in_errors=True, strict=True)

    id: int = Field(gt=0)
    slug: str = Field(pattern=r"^[a-zA-Z0-9-]+$")
    client_id: str = Field(min_length=1)
    client_secret: str = Field(min_length=1, repr=False)
    pem: str = Field(min_length=1, repr=False)
    origin: str
    project_id: int

    @property
    def install_url(self) -> str:
        return f"https://github.com/apps/{self.slug}/installations/new"


async def convert_manifest(
    client: httpx.AsyncClient, code: str, origin: str, project_id: int
) -> AppCredentials:
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", code):
        raise GitHubError("github_invalid_code")
    url = f"{API_URL}/app-manifests/{code}/conversions"
    result = obj(await _request(client, None, url, {}))
    try:
        app = AppCredentials.model_validate({**result, "origin": origin, "project_id": project_id})
    except ValueError:
        raise GitHubError("github_invalid_response") from None
    await asyncio.to_thread(_app_jwt, app.id, app.pem)
    return app


async def verify_installation(
    client: httpx.AsyncClient, path: str, oauth: Object, app_id: int, private_key: str
) -> tuple[Repository, tuple[int, int]]:
    auth = obj(await _request(client, None, "https://github.com/login/oauth/access_token", oauth))
    token = auth.get("access_token")
    if not isinstance(token, str) or not token or not token.isascii() or not token.isprintable():
        raise GitHubError("github_authorization_failed")
    url = f"{API_URL}/repos/{path}"
    repository = obj(await _request(client, token, url, None))
    if obj(repository.get("permissions")).get("admin") is not True:
        raise GitHubError("github_admin_required")
    repo_id = repository.get("id")
    branch = repository.get("default_branch")
    if type(repo_id) is not int or repo_id <= 0 or not isinstance(branch, str):
        raise GitHubError("github_invalid_response")
    app_token = await asyncio.to_thread(_app_jwt, app_id, private_key)
    installation = obj(await _request(client, app_token, url + "/installation", None))
    installation_id = installation.get("id")
    if (
        type(installation_id) is not int
        or installation_id <= 0
        or installation.get("app_id") != app_id
    ):
        raise GitHubError("github_installation_mismatch")
    repo = Repository("github", path, branch)
    binding = (installation_id, repo_id)
    await GitHubAPI.connect(client, repo, binding, app_id, private_key, write=False)
    return repo, binding
