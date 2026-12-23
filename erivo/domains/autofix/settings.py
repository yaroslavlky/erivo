import asyncio
import hashlib
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Literal

import orjson

from erivo.adapters import codex
from erivo.adapters.autofix.kubernetes import ContainerProfile, KubernetesConfig
from erivo.api.errors import DomainError, forbidden
from erivo.core.crypto import ENCRYPTED_PREFIX, SecretBox
from erivo.core.db import Database
from erivo.core.settings import Settings
from erivo.domains.audit.models import AuditEvent, AuditField
from erivo.domains.audit.repository import AuditRepository
from erivo.domains.autofix.github import GitHubError, binding_for, project_app
from erivo.domains.autofix.github_connection import configured, install_url
from erivo.domains.autofix.models import PATCH_TTL, AutoFixConfig, AutoFixRun
from erivo.domains.autofix.repository import AutoFixRepository
from erivo.domains.autofix.schemas import (
    AutoFixHistoryOut,
    AutoFixProvider,
    AutoFixRunOut,
    AutoFixSettingsIn,
    AutoFixSettingsOut,
    Harness,
    Verification,
)
from erivo.domains.identity.entities import AuthenticatedUser
from erivo.domains.investigation.evidence import as_utc
from erivo.domains.issues.access import IssueAccess
from erivo.domains.organizations.access import OrganizationAccess
from erivo.domains.projects.access import ProjectAccess
from erivo.domains.projects.models import Project
from erivo.domains.suspects.provider import configured_repository


@dataclass(frozen=True, slots=True)
class ModelConfig:
    provider: AutoFixProvider
    model: str
    api_key: str = field(repr=False)
    base_url: str | None = field(default=None, kw_only=True)
    refresh: Callable[[str], Awaitable[None]] | None = field(default=None, kw_only=True, repr=False)


@dataclass(frozen=True, slots=True)
class RuntimeConfig(ModelConfig):
    project_id: int
    version: int
    mode: Literal["analyze", "suggest", "draft_pr"]
    profile: str
    installation_id: int
    repository_id: int
    repository: str
    branch: str
    harness: Harness = "native"
    verification: Verification = "static"


@dataclass(frozen=True, slots=True)
class _Binding:
    installation_id: int
    repository_id: int
    repository: str
    branch: str

    def fingerprint(self, project: Project, profile: dict[str, str] | None) -> str:
        data = [self, project.settings.get("scrub"), profile]
        return hashlib.sha256(orjson.dumps(data, option=orjson.OPT_SORT_KEYS)).hexdigest()


def runtime_config(settings: Settings) -> KubernetesConfig:
    if len(settings.SECRET_KEY.strip()) < 32:
        raise ValueError("AutoFix requires a private SECRET_KEY of at least 32 characters")
    return KubernetesConfig(
        namespace=settings.AUTOFIX_NAMESPACE,
        gateway_url=settings.AUTOFIX_GATEWAY_URL,
        profiles={
            k: ContainerProfile.model_validate(v) for k, v in settings.AUTOFIX_PROFILES.items()
        },
        api_url=settings.AUTOFIX_KUBE_API,
        token_file=settings.AUTOFIX_TOKEN_FILE,
        runtime_class=settings.AUTOFIX_RUNTIME_CLASS,
    )


class AutoFixSettingsService:
    def __init__(self, database: Database, secrets: SecretBox, settings: Settings) -> None:
        self._signins = asyncio.Semaphore(4)
        self._database = database
        self._secrets = secrets
        self._settings = settings

    async def sign_in(
        self, user: AuthenticatedUser, org: str, project: str, version: int
    ) -> AsyncIterator[bytes]:
        view = await self.get(user, org, project)
        if view.version != version:
            raise DomainError(409, "autofix_conflict", "Reload project settings")
        if self._signins.locked() or len(self._settings.SECRET_KEY.strip()) < 32:
            raise DomainError(503, "autofix_unavailable", "ChatGPT login unavailable")
        return self._login_stream(user, org, project, version)

    async def _login_stream(
        self, user: AuthenticatedUser, org: str, project: str, version: int
    ) -> AsyncIterator[bytes]:
        # Keep the device flow on one API replica. No tokens or polling handles go to the browser.
        async with self._signins:
            ready: asyncio.Future[tuple[str, str]] = asyncio.get_running_loop().create_future()
            task = asyncio.create_task(codex.login(ready))
            try:
                async with asyncio.timeout(30):
                    await asyncio.wait([ready, task], return_when=asyncio.FIRST_COMPLETED)
                    if not ready.done():
                        raise ValueError
                    url, code = ready.result()
                yield orjson.dumps({"url": url, "code": code}, option=orjson.OPT_APPEND_NEWLINE)
                async with asyncio.timeout(900):
                    while not task.done():
                        if not (await asyncio.wait([task], timeout=15))[0]:
                            yield b"\n"
                    auth = task.result()
                if not auth:
                    raise ValueError
                body = AutoFixSettingsIn(
                    provider="chatgpt",
                    model="default",
                    mode="disabled",
                    version=version,
                    chat_enabled=True,
                    consent=False,
                )
                await self.update(user, org, project, body, auth=auth)
                yield b'{"connected":true}\n'
            except (OSError, ValueError, DomainError):
                yield b'{"connected":false}\n'
            finally:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    def _binding(self, project: Project, config: AutoFixConfig | None) -> _Binding | None:
        ids = binding_for(self._settings.AUTOFIX_GITHUB_BINDINGS, project.id, config)
        repo = configured_repository(project)
        # Split deployments can keep operator credentials exclusively on beat.
        local_app = (
            config
            and "github_app" in config.options
            and project.id not in self._settings.AUTOFIX_GITHUB_BINDINGS
        )
        if (
            not local_app
            and (self._settings.lite or self._settings.SERVER_ROLE != "api")
            and (
                self._settings.AUTOFIX_GITHUB_APP_ID <= 0
                or not self._settings.AUTOFIX_GITHUB_PRIVATE_KEY.strip()
            )
        ):
            return None
        if not ids or min(ids) < 1 or not repo or repo.provider != "github":
            return None
        return _Binding(*ids, repo.path, repo.branch)

    def _view(self, project: Project, config: AutoFixConfig | None) -> AutoFixSettingsOut:
        profiles = self._settings.AUTOFIX_PROFILES
        binding = self._binding(project, config)
        options = config.options if config else {}
        managed = project.id in self._settings.AUTOFIX_GITHUB_BINDINGS
        registered = not managed and "github_app" in options
        try:
            app = project_app(config, self._secrets) if registered else None
        except GitHubError:
            binding = app = None
        connectable = not managed and (
            app is not None if registered else configured(self._settings)
        )
        compatible_url = self._settings.AUTOFIX_COMPATIBLE_URL or None
        gateway_ready = False
        if self._settings.AUTOFIX_GATEWAY_URL and profiles:
            try:
                runtime_config(self._settings)
            except ValueError:
                pass
            else:
                gateway_ready = True
        result = AutoFixSettingsOut(
            gateway_ready=gateway_ready,
            compatible_url=compatible_url,
            harness=options.get("harness", "hermes" if "profile" in options else "native"),
            verification=options.get(
                "verification", "runner" if "profile" in options else "static"
            ),
            version=config.version if config else 0,
            mode="disabled",
            provider=options.get("provider", "openai"),
            model=options.get("model", ""),
            profile=options.get("profile", ""),
            consent=options.get("consent", False),
            has_api_key=bool(config and config.encrypted_key),
            profiles=sorted(profiles),
            github_bound=binding is not None,
            github_connectable=connectable,
            github_setup_available=not managed
            and not registered
            and not connectable
            and not options.get("github")
            and len(self._settings.SECRET_KEY.strip()) >= 32,
            github_app_registered=registered,
            github_connected=bool(options.get("github")) and not managed,
            github_install_url=app.install_url if app else install_url(self._settings),
        )
        needs_runner = result.harness == "hermes" or result.verification == "runner"
        if result.provider == "compatible" and (
            not compatible_url or options.get("base_url") != compatible_url
        ):
            result.has_api_key = result.consent = False
        result.chat_enabled = bool(
            options.get("chat_enabled")
            and result.has_api_key
            and result.model
            and project.is_active
            and len(self._settings.SECRET_KEY.strip()) >= 32
        )
        if not binding or binding.fingerprint(
            project, profiles.get(result.profile) if needs_runner else None
        ) != options.get("binding"):
            result.consent = False
        if (
            config
            and config.mode in ("analyze", "suggest", "draft_pr")
            and len(self._settings.SECRET_KEY.strip()) >= 32
            and (result.verification != "ci" or config.mode == "draft_pr")
            and project.is_active
            and result.has_api_key
            and result.consent
            and result.model
            and (not needs_runner or (gateway_ready and result.profile in profiles))
        ):
            result.mode = config.mode
        return result

    def _refresh(self, config: AutoFixConfig) -> Callable[[str], Awaitable[None]] | None:
        if config.options.get("provider") != "chatgpt":
            return None
        project_id, original = config.project_id, config.encrypted_key

        async def persist(auth: str) -> None:
            async with self._database.transaction() as session:
                current = await AutoFixRepository(session).config(project_id, lock=True)
                if current and current.encrypted_key == original:
                    current.encrypted_key = self._secrets.encrypt(auth)

        return persist

    def chat_model(
        self, project: Project, config: AutoFixConfig | None, user_id: int
    ) -> ModelConfig | None:
        if (
            not config
            or not config.encrypted_key
            or not config.encrypted_key.startswith(ENCRYPTED_PREFIX)
        ):
            return None
        view = self._view(project, config)
        if not view.chat_enabled or not self._may_use(config, user_id):
            return None
        try:
            key = self._secrets.decrypt(config.encrypted_key)
        except ValueError:
            return None
        return ModelConfig(
            view.provider,
            view.model,
            key,
            base_url=config.options.get("base_url"),
            refresh=self._refresh(config),
        )

    async def runtime(self, project_id: int) -> RuntimeConfig | None:
        async with self._database.session() as session:
            repository = AutoFixRepository(session)
            project = await repository.project(project_id)
            config = await repository.config(project_id)
            if project is None or not config or not config.encrypted_key:
                return None
            binding = self._binding(project, config)
            view = self._view(project, config)
            if not binding or view.mode == "disabled":
                return None
            if not config.encrypted_key.startswith(ENCRYPTED_PREFIX):
                return None
            try:
                key = self._secrets.decrypt(config.encrypted_key)
            except ValueError:
                return None
            return RuntimeConfig(
                project_id=project_id,
                version=config.version,
                mode=view.mode,
                provider=view.provider,
                model=view.model,
                profile=view.profile,
                repository=binding.repository,
                branch=binding.branch,
                installation_id=binding.installation_id,
                repository_id=binding.repository_id,
                api_key=key,
                harness=view.harness,
                verification=view.verification,
                base_url=config.options.get("base_url"),
                refresh=self._refresh(config),
            )

    async def get(self, user: AuthenticatedUser, org: str, project_ref: str) -> AutoFixSettingsOut:
        async with self._database.session() as session:
            project = await ProjectAccess(session).require(user, org, project_ref, write=True)
            config = await AutoFixRepository(session).config(project.id)
            return self._view(project, config)

    @staticmethod
    def _may_use(config: AutoFixConfig | None, user_id: int) -> bool:
        return (
            not config
            or config.options.get("provider") != "chatgpt"
            or config.options.get("chatgpt_owner") == user_id
        )

    def _credential(
        self,
        config: AutoFixConfig,
        body: AutoFixSettingsIn,
        user_id: int,
        auth: str | None,
        base_url: str | None,
    ) -> None:
        if body.provider == "chatgpt":
            if body.api_key is not None or body.harness != "native":
                raise DomainError(422, "autofix_unavailable", "Use ChatGPT sign-in and native mode")
            if auth:
                config.encrypted_key = self._secrets.encrypt(auth)
            elif config.options.get("chatgpt_owner") != user_id:
                raise forbidden()
        elif body.api_key is not None:
            key = body.api_key.get_secret_value()
            config.encrypted_key = self._secrets.encrypt(key) if key else None
        elif (
            config.options.get("provider") != body.provider
            or config.options.get("base_url") != base_url
        ):
            config.encrypted_key = None

    def _save(
        self,
        project: Project,
        config: AutoFixConfig,
        body: AutoFixSettingsIn,
        user_id: int,
        auth: str | None,
    ) -> AutoFixSettingsOut:
        if config.version != body.version:
            raise DomainError(409, "autofix_conflict", "AutoFix settings changed, reload first")
        if (body.api_key or body.chat_enabled or body.mode != "disabled") and len(
            self._settings.SECRET_KEY.strip()
        ) < 32:
            raise DomainError(503, "autofix_unavailable", "AutoFix requires a secure secret")
        base_url = self._settings.AUTOFIX_COMPATIBLE_URL if body.provider == "compatible" else None
        if (
            base_url
            and body.compatible_url != base_url
            and (body.api_key or body.chat_enabled or body.mode != "disabled")
        ):
            raise DomainError(409, "autofix_conflict", "Model endpoint changed, reload first")
        self._credential(config, body, user_id, auth, base_url)
        binding = self._binding(project, config)
        needs_runner = body.harness == "hermes" or body.verification == "runner"
        profile = self._settings.AUTOFIX_PROFILES.get(body.profile) if needs_runner else None
        config.version += 1
        config.mode = body.mode
        config.options = {
            **{k: v for k, v in config.options.items() if k in ("github", "github_app")},
            **({"chatgpt_owner": user_id} if body.provider == "chatgpt" else {}),
            "chat_enabled": body.chat_enabled,
            "provider": body.provider,
            "base_url": base_url,
            "harness": body.harness,
            "verification": body.verification,
            "model": body.model,
            "profile": body.profile,
            "consent": body.consent,
            "binding": binding.fingerprint(project, profile) if binding else None,
        }
        view = self._view(project, config)
        if view.mode != body.mode or view.chat_enabled != body.chat_enabled:
            raise DomainError(
                422,
                "autofix_unavailable",
                "Configure the AutoFix gateway and runner profile"
                if needs_runner and not view.gateway_ready
                else "Check GitHub, verification, profile, model, key and consent",
            )
        return view

    async def update(
        self,
        user: AuthenticatedUser,
        org: str,
        project_ref: str,
        body: AutoFixSettingsIn,
        *,
        auth: str | None = None,
    ) -> AutoFixSettingsOut:
        async with self._database.transaction() as session:
            project = await ProjectAccess(session).require(user, org, project_ref, write=True)
            repository = AutoFixRepository(session)
            config = await repository.config_for_update(project.id)
            result = self._save(project, config, body, user.id, auth)
            await repository.revoke(project.id)
            AuditRepository(session).record(
                user,
                project.organization_id,
                AuditEvent.PROJECT_UPDATED,
                project.id,
                project_id=project.id,
                fields=(AuditField.SETTINGS,),
            )
            return result

    def _history_item(self, run: AutoFixRun, *, allow_patch: bool) -> AutoFixRunOut:
        item = AutoFixRunOut.model_validate(run)
        history = run.state.get("history", run.state)
        for key in ("base_sha", "mode", "model", "harness", "verification", "check_status"):
            if key in history:
                setattr(item, key, history[key])
        patch = run.state.get("patch")
        if (
            allow_patch
            and patch
            and run.finished_at
            and as_utc(run.finished_at) + PATCH_TTL > datetime.now(UTC)
            and patch.startswith(ENCRYPTED_PREFIX)
        ):
            item.patch = self._secrets.decrypt(patch)
        return item

    async def history(self, user: AuthenticatedUser, issue_id: int) -> AutoFixHistoryOut:
        async with self._database.session() as session:
            row = await IssueAccess(session).require(user, issue_id)
            organization = await OrganizationAccess(session).require(user, str(row.organization_id))
            repository = AutoFixRepository(session)
            project = await repository.project(row.issue.project_id)
            config = await repository.config(row.issue.project_id)
            mode = self._view(project, config).mode if project else "disabled"
            runs = await repository.history(issue_id)
            can_start = (
                mode != "disabled"
                and self._may_use(config, user.id)
                and row.issue.status == "unresolved"
                and organization.role in ("owner", "manager")
                and bool({"*", "event:write", "event:admin"}.intersection(user.scopes))
                and not any(run.status in ("queued", "running") for run in runs)
            )
            allow_patch = (
                mode != "disabled"
                and organization.role in ("owner", "manager")
                and bool(
                    {"*", "project:read", "project:write", "project:admin"}.intersection(
                        user.scopes
                    )
                )
            )
            return AutoFixHistoryOut(
                items=[
                    self._history_item(
                        run,
                        allow_patch=bool(
                            allow_patch and config and config.version == run.config_version
                        ),
                    )
                    for run in runs
                ],
                mode=mode,
                can_start=can_start,
            )

    async def start(self, user: AuthenticatedUser, issue_id: int) -> AutoFixRunOut:
        async with self._database.transaction() as session:
            row = await IssueAccess(session).require(user, issue_id, write=True)
            repository = AutoFixRepository(session)
            # manual acquires the project lock. Invalid consent rolls back the enqueue.
            run = await repository.manual(issue_id, row.issue.project_id)
            project = await repository.project(row.issue.project_id)
            config = await repository.config(row.issue.project_id)
            if not self._may_use(config, user.id):
                raise forbidden()
            if not project or self._view(project, config).mode == "disabled":
                raise DomainError(409, "autofix_disabled", "AutoFix is not enabled")
            if run is None:
                raise DomainError(409, "autofix_unavailable", "Issue is not eligible for AutoFix")
            return AutoFixRunOut.model_validate(run)
