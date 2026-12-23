"""Connect a project to a GitHub App installation authorized by a repository admin."""

import base64
import hashlib
import secrets
from urllib.parse import urlencode

import httpx
import orjson
from cryptography.fernet import Fernet, InvalidToken

from erivo.api.errors import DomainError, forbidden
from erivo.core.db import Database
from erivo.core.settings import Settings
from erivo.domains.audit.models import AuditEvent, AuditField
from erivo.domains.audit.repository import AuditRepository
from erivo.domains.autofix.github import validate_ref
from erivo.domains.autofix.github_api import GitHubError, verify_installation
from erivo.domains.autofix.github_schemas import GitHubConnectIn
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
        self._callback = settings.PUBLIC_URL.rstrip("/") + "/github/callback"
        # Separate the short-lived OAuth state from persisted application secrets.
        key = hashlib.sha256(f"erivo:github:{settings.SECRET_KEY}".encode()).digest()
        self._state = Fernet(base64.urlsafe_b64encode(key))

    def _allow(self, project_id: int) -> None:
        if project_id in self._settings.AUTOFIX_GITHUB_BINDINGS:
            raise DomainError(409, "github_managed", "GitHub is managed by the operator")

    async def _context(self, user: AuthenticatedUser, org: str, project: str) -> list[int]:
        async with self._database.session() as session:
            target = await ProjectAccess(session).require(user, org, project, write=True)
            self._allow(target.id)
            if not configured(self._settings):
                raise DomainError(503, "github_unconfigured", "GitHub App is not configured")
            config = await AutoFixRepository(session).config(target.id)
            return [user.id, user.token_id, target.id, config.version if config else 0]

    async def authorize(
        self, user: AuthenticatedUser, org: str, project: str, repository: str
    ) -> str:
        context = await self._context(user, org, project)
        verifier = secrets.token_urlsafe(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        state = self._state.encrypt(orjson.dumps([context, repository, verifier]))
        return "https://github.com/login/oauth/authorize?" + urlencode(
            {
                "client_id": self._settings.AUTOFIX_GITHUB_CLIENT_ID,
                "redirect_uri": self._callback,
                "state": state,
                "code_challenge": challenge.rstrip(b"="),
                "code_challenge_method": "S256",
            }
        )

    async def connect(
        self, user: AuthenticatedUser, org: str, project: str, body: GitHubConnectIn
    ) -> None:
        context = await self._context(user, org, project)
        try:
            state = self._state.decrypt(body.state.get_secret_value().encode(), ttl=600)
        except InvalidToken:
            raise forbidden() from None
        original, path, verifier = orjson.loads(state)
        if original != context:
            raise forbidden()
        try:
            repo, ids = await verify_installation(
                self._client,
                path,
                {
                    "client_id": self._settings.AUTOFIX_GITHUB_CLIENT_ID,
                    "client_secret": self._settings.AUTOFIX_GITHUB_CLIENT_SECRET,
                    "redirect_uri": self._callback,
                    "code": body.code.get_secret_value(),
                    "code_verifier": verifier,
                },
                self._settings.AUTOFIX_GITHUB_APP_ID,
                self._settings.AUTOFIX_GITHUB_PRIVATE_KEY,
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
    ) -> None:
        async with self._database.transaction() as session:
            target = await ProjectAccess(session).require(user, org, project, write=True)
            self._allow(target.id)
            runs = AutoFixRepository(session)
            config = await runs.config_for_update(target.id)
            options = {k: v for k, v in config.options.items() if k not in ("github", "binding")}
            if repo:
                if context != [user.id, user.token_id, target.id, config.version]:
                    raise forbidden()
                target.settings = {
                    **target.settings,
                    "repository": {
                        "provider": "github",
                        "url": repo.web,
                        "branch": repo.branch,
                    },
                }
                options["github"] = ids
            elif "github" not in config.options:
                raise DomainError(409, "github_unbound", "No GitHub connection")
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
