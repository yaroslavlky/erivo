"""Connect a project to a GitHub App installation authorized by a repository admin."""

import base64
import hashlib
import re
import secrets
from urllib.parse import urlencode

import httpx
import orjson
from cryptography.fernet import Fernet, InvalidToken

from erivo.api.errors import DomainError, forbidden
from erivo.core.crypto import SecretBox
from erivo.core.db import Database
from erivo.core.settings import Settings
from erivo.domains.audit.models import AuditEvent, AuditField
from erivo.domains.audit.repository import AuditRepository
from erivo.domains.autofix.github import project_app, validate_ref
from erivo.domains.autofix.github_api import (
    AppCredentials,
    GitHubError,
    convert_manifest,
    verify_installation,
)
from erivo.domains.autofix.github_schemas import (
    GitHubConnectIn,
    GitHubManifestIn,
    GitHubManifestOut,
)
from erivo.domains.autofix.repository import AutoFixRepository
from erivo.domains.identity.entities import AuthenticatedUser
from erivo.domains.projects.access import ProjectAccess
from erivo.domains.suspects.provider import Repository


def configured(settings: Settings) -> bool:
    return bool(
        settings.AUTOFIX_GITHUB_CLIENT_ID
        and settings.AUTOFIX_GITHUB_CLIENT_SECRET
        and settings.AUTOFIX_GITHUB_APP_ID > 0
        and settings.AUTOFIX_GITHUB_PRIVATE_KEY.strip()
        and len(settings.SECRET_KEY.strip()) >= 32
    )


def install_url(settings: Settings) -> str | None:
    slug = settings.AUTOFIX_GITHUB_SLUG
    return f"https://github.com/apps/{slug}/installations/new" if slug else None


class GitHubConnection:
    def __init__(self, database: Database, client: httpx.AsyncClient, settings: Settings) -> None:
        self._database = database
        self._client = client
        self._settings = settings
        self._box = SecretBox(settings.SECRET_KEY)
        # Separate the short-lived OAuth state from persisted application secrets.
        key = hashlib.sha256(f"erivo:github:{settings.SECRET_KEY}".encode()).digest()
        self._state = Fernet(base64.urlsafe_b64encode(key))

    def _allow(self, project_id: int) -> None:
        if project_id in self._settings.AUTOFIX_GITHUB_BINDINGS:
            raise DomainError(409, "github_managed", "GitHub is managed by the operator")

    async def _context(
        self, user: AuthenticatedUser, org: str, project: str, *, setup: bool = False
    ) -> tuple[list[int], AppCredentials | None]:
        async with self._database.session() as session:
            target = await ProjectAccess(session).require(user, org, project, write=True)
            self._allow(target.id)
            if len(self._settings.SECRET_KEY.strip()) < 32:
                raise DomainError(503, "github_unconfigured", "GitHub requires a secure secret")
            config = await AutoFixRepository(session).config(target.id)
            try:
                app = project_app(config, self._box)
            except GitHubError:
                raise DomainError(409, "github_app_invalid", "Reconnect the GitHub App") from None
            if setup:
                if app or configured(self._settings) or (config and config.options.get("github")):
                    raise DomainError(409, "github_configured", "GitHub App already configured")
            elif not app and not configured(self._settings):
                raise DomainError(503, "github_unconfigured", "GitHub App is not configured")
            return [user.id, user.token_id, target.id, config.version if config else 0], app

    def _verify_state(
        self, body: GitHubConnectIn, context: list[int], flow: str
    ) -> tuple[str, str]:
        try:
            state = self._state.decrypt(body.state.get_secret_value().encode(), ttl=600)
        except InvalidToken:
            raise forbidden() from None
        decoded = orjson.loads(state)
        if len(decoded) != 4:
            raise forbidden()
        original, kind, value, verifier = decoded
        if original != context or kind != flow:
            raise forbidden()
        return value, verifier

    async def manifest(
        self,
        user: AuthenticatedUser,
        org: str,
        project: str,
        body: GitHubManifestIn,
        request_origin: str,
    ) -> GitHubManifestOut:
        context, _ = await self._context(user, org, project, setup=True)
        origin = body.origin
        allowed = {
            request_origin,
            self._settings.PUBLIC_URL.rstrip("/"),
            *self._settings.FRONTEND_ORIGINS,
        }
        if origin not in allowed or not re.fullmatch(
            r"(?:https://[a-zA-Z0-9.-]+|http://(?:localhost|127[.]0[.]0[.]1|\[::1\]))(?::[0-9]{1,5})?",
            origin,
        ):
            raise DomainError(422, "github_invalid_origin", "Use an HTTPS or local Erivo origin")
        callback = origin + "/github/callback"
        owner = body.repository.split("/")[0]
        scope = f"/organizations/{owner}" if body.organization else ""
        state = self._state.encrypt(orjson.dumps([context, "manifest", origin, ""]))
        manifest = {
            "name": f"Erivo-{secrets.token_hex(5)}",
            "url": origin,
            "redirect_url": callback,
            "callback_urls": [callback],
            "setup_url": callback,
            "public": False,
            "hook_attributes": {"active": False},
            "default_permissions": {"contents": "write", "pull_requests": "write"},
        }
        return GitHubManifestOut(
            url=f"https://github.com{scope}/settings/apps/new?" + urlencode({"state": state}),
            manifest=orjson.dumps(manifest).decode(),
        )

    async def register(
        self, user: AuthenticatedUser, org: str, project: str, body: GitHubConnectIn
    ) -> str:
        context, _ = await self._context(user, org, project, setup=True)
        origin, _ = self._verify_state(body, context, "manifest")
        try:
            app = await convert_manifest(
                self._client, body.code.get_secret_value(), origin, context[2]
            )
        except GitHubError as exc:
            raise DomainError(502, exc.reason, "Cannot register GitHub App") from None
        await self._save(user, org, project, context=context, app=app)
        return app.install_url + "?" + urlencode({"state": secrets.token_urlsafe(32)})

    def _callback(self, app: AppCredentials | None) -> str:
        origin = app.origin if app else self._settings.PUBLIC_URL.rstrip("/")
        return origin + "/github/callback"

    async def authorize(
        self, user: AuthenticatedUser, org: str, project: str, repository: str
    ) -> str:
        context, app = await self._context(user, org, project)
        verifier = secrets.token_urlsafe(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        state = self._state.encrypt(orjson.dumps([context, "oauth", repository, verifier]))
        return "https://github.com/login/oauth/authorize?" + urlencode(
            {
                "client_id": app.client_id if app else self._settings.AUTOFIX_GITHUB_CLIENT_ID,
                "redirect_uri": self._callback(app),
                "state": state,
                "code_challenge": challenge.rstrip(b"="),
                "code_challenge_method": "S256",
            }
        )

    async def connect(
        self, user: AuthenticatedUser, org: str, project: str, body: GitHubConnectIn
    ) -> None:
        context, app = await self._context(user, org, project)
        path, verifier = self._verify_state(body, context, "oauth")
        try:
            repo, ids = await verify_installation(
                self._client,
                path,
                {
                    "client_id": app.client_id if app else self._settings.AUTOFIX_GITHUB_CLIENT_ID,
                    "client_secret": app.client_secret
                    if app
                    else self._settings.AUTOFIX_GITHUB_CLIENT_SECRET,
                    "redirect_uri": self._callback(app),
                    "code": body.code.get_secret_value(),
                    "code_verifier": verifier,
                },
                app.id if app else self._settings.AUTOFIX_GITHUB_APP_ID,
                app.pem if app else self._settings.AUTOFIX_GITHUB_PRIVATE_KEY,
            )
            validate_ref(repo.branch)
        except GitHubError as exc:
            raise DomainError(
                502 if exc.retryable else 403, exc.reason, "Cannot verify GitHub access"
            ) from None
        await self._save(user, org, project, repo, ids, context)

    async def disconnect(self, user: AuthenticatedUser, org: str, project: str) -> None:
        await self._save(user, org, project)

    async def _save(
        self,
        user: AuthenticatedUser,
        org: str,
        project: str,
        repo: Repository | None = None,
        ids: tuple[int, int] | None = None,
        context: list[int] | None = None,
        app: AppCredentials | None = None,
    ) -> None:
        async with self._database.transaction() as session:
            target = await ProjectAccess(session).require(user, org, project, write=True)
            self._allow(target.id)
            runs = AutoFixRepository(session)
            config = await runs.config_for_update(target.id)
            options = {k: v for k, v in config.options.items() if k not in ("github", "binding")}
            if context is not None and context != [
                user.id,
                user.token_id,
                target.id,
                config.version,
            ]:
                raise forbidden()
            if app:
                options["github_app"] = self._box.encrypt(app.model_dump_json())
            elif repo:
                target.settings = {
                    **target.settings,
                    "repository": {
                        "provider": "github",
                        "url": repo.web,
                        "branch": repo.branch,
                    },
                }
                options["github"] = ids
            else:
                if "github_app" not in options and "github" not in config.options:
                    raise DomainError(409, "github_unbound", "No GitHub connection")
                options.pop("github_app", None)
            config.options = {**options, "consent": False}
            config.mode = "disabled"
            config.version += 1
            await runs.revoke(target.id)
            AuditRepository(session).record(
                user,
                target.organization_id,
                AuditEvent.PROJECT_UPDATED,
                target.id,
                project_id=target.id,
                fields=(AuditField.SETTINGS,),
            )
