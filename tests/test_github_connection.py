import base64
import hashlib
import json
from dataclasses import replace
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from pydantic import ValidationError
from test_autofix_github import REPO, SNAPSHOT, GitHub
from test_autofix_github import key as key
from test_autofix_settings import BODY, HISTORY, MANAGER, MEMBER, SETTINGS
from test_autofix_settings import resources as resources

from erivo.api.errors import DomainError
from erivo.domains.autofix.github import GitHubApp, GitHubError
from erivo.domains.autofix.github_connection import GitHubConnection, install_url
from erivo.domains.autofix.github_schemas import GitHubAuthorizeIn, GitHubConnectIn
from erivo.domains.autofix.models import AutoFixConfig
from erivo.domains.projects.models import Project


@pytest.fixture
async def connection(resources, key):
    _, _, database, settings, _ = resources
    settings.AUTOFIX_GITHUB_BINDINGS.clear()
    settings.AUTOFIX_GITHUB_PRIVATE_KEY = key
    settings.AUTOFIX_GITHUB_CLIENT_ID = "client"
    settings.AUTOFIX_GITHUB_CLIENT_SECRET = "client-secret"
    settings.AUTOFIX_GITHUB_SLUG = "app"
    github = GitHub(key)
    github.admin = True
    github.app_id = 1
    github.oauth = []

    def handle(request):
        if request.url.host == "github.com":
            assert request.url.path == "/login/oauth/access_token"
            assert "authorization" not in request.headers
            github.oauth.append(json.loads(request.content))
            return httpx.Response(200, json={"access_token": "user-token"})
        assert request.url.host == "api.github.com"
        if request.headers["authorization"] == "Bearer user-token":
            assert request.url.path == f"/repos/{REPO}"
            return httpx.Response(
                200,
                json={
                    "id": 4,
                    "default_branch": "main",
                    "permissions": {"admin": github.admin},
                },
            )
        if request.url.path == f"/repos/{REPO}/installation":
            return httpx.Response(200, json={"id": 3, "app_id": github.app_id})
        return github.handle(request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
        service = GitHubConnection(database, client, settings)
        app = GitHubApp(client, 1, key, {}, database)
        yield service, app, github


async def authorize(service):
    redirect = await service.authorize(MANAGER, "org", "project", REPO)
    url = urlsplit(redirect)
    assert url.netloc == "github.com"
    query = parse_qs(url.query)
    assert query["client_id"] == ["client"]
    assert query["code_challenge_method"] == ["S256"]
    return GitHubConnectIn(code="single-use", state=query["state"][0]), query


async def test_connect_use_and_revoke_binding(resources, connection):
    api, settings_service, db, settings, _ = resources
    service, app, github = connection
    assert install_url(settings) == "https://github.com/apps/app/installations/new"
    body, query = await authorize(service)
    await service.connect(MANAGER, "org", "project", body)
    (oauth,) = github.oauth
    verifier = oauth["code_verifier"]
    assert query["code_challenge"] == [
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    ]
    assert oauth["redirect_uri"] == settings.PUBLIC_URL + "/github/callback"
    assert oauth["code"] == "single-use"
    assert not github.write
    async with db.session() as session:
        config = await session.get(AutoFixConfig, 42)
        project = await session.get(Project, 42)
        assert config.options["github"] == [3, 4]
        assert "user-token" not in repr(config.options)
        assert project.settings["repository"]["url"] == f"https://github.com/{REPO}"
    view = await settings_service.get(MANAGER, "org", "project")
    assert view.github_connected and view.github_bound and not view.consent
    assert view.mode == "disabled"
    with pytest.raises(DomainError):
        await service.connect(MANAGER, "org", "project", body)
    assert len(github.oauth) == 1
    response = await api.put(SETTINGS, json={**BODY, "version": view.version})
    assert response.status_code == 200 and response.json()["github_connected"]
    assert (await api.post(HISTORY)).status_code == 200
    await app.ensure_current(project, SNAPSHOT)
    await service.disconnect(MANAGER, "org", "project")
    view = await settings_service.get(MANAGER, "org", "project")
    assert not view.consent and not view.github_connected and view.mode == "disabled"
    assert (await api.get(HISTORY)).json()["items"][0]["status"] == "cancelled"
    with pytest.raises(GitHubError, match="unbound"):
        await app.ensure_current(project, SNAPSHOT)


async def test_authorization_is_bound_to_session_project_and_operator(connection, resources):
    service, _, github = connection
    _, _, database, settings, _ = resources
    async with database.transaction() as session:
        session.add(Project(id=43, organization_id=1, name="Other", slug="other", settings={}))
    body, _ = await authorize(service)
    for user, project in [
        (MEMBER, "project"),
        (replace(MANAGER, token_id=8), "project"),
        (MANAGER, "other"),
    ]:
        with pytest.raises(DomainError):
            await service.connect(user, "org", project, body)
    with pytest.raises(DomainError):
        await service.connect(
            MANAGER, "org", "project", GitHubConnectIn(code="code", state="forged")
        )
    settings.AUTOFIX_GITHUB_BINDINGS[42] = (1, 2)
    with pytest.raises(DomainError, match="operator"):
        await service.connect(MANAGER, "org", "project", body)
    with pytest.raises(DomainError, match="operator"):
        await service.disconnect(MANAGER, "org", "project")
    assert not github.oauth


@pytest.mark.parametrize(("field", "value"), [("admin", False), ("app_id", 9), ("repo_id", 8)])
async def test_require_admin_same_app_and_verified_repository(connection, resources, field, value):
    service, _, github = connection
    _, _, db, _, _ = resources
    setattr(github, field, value)
    body, _ = await authorize(service)
    with pytest.raises(DomainError, match="Cannot verify"):
        await service.connect(MANAGER, "org", "project", body)
    async with db.session() as session:
        assert await session.get(AutoFixConfig, 42) is None


def test_reject_arbitrary_urls_and_installation_ids():
    with pytest.raises(ValidationError):
        GitHubAuthorizeIn(repository="org/../../admin")
    with pytest.raises(ValidationError):
        GitHubConnectIn(code="code", state="state", installation_id=1234)
