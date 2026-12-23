from dataclasses import replace

import httpx
import orjson
import pytest
from dishka import Provider, Scope, make_async_container, provide
from dishka.integrations.fastapi import setup_dishka
from fastapi import FastAPI
from test_autofix_settings import BODY, MANAGER, MEMBER, SETTINGS
from test_autofix_settings import resources as resources

from erivo.api.errors import install_errors
from erivo.domains.identity.entities import AuthenticatedUser
from erivo.domains.investigation.chat import ChatService
from erivo.domains.investigation.controller import router
from erivo.domains.projects.models import Project
from erivo.domains.teams.models import PrivateProject

CHAT = "/api/0/projects/org/project/agent/chat/"
ENABLE = {
    **BODY,
    "mode": "disabled",
    "chat_enabled": True,
    "consent": False,
    "harness": "native",
    "verification": "static",
    "profile": "",
}
QUESTION = {"messages": [{"role": "user", "content": "How many failures?"}], "issue_id": 12}


@pytest.fixture
async def chat(resources):
    _, configs, database, _, users = resources
    requests = []
    replies = []

    def reply(request):
        assert request.url == "https://api.openai.com/v1/chat/completions"
        requests.append(orjson.loads(request.content))
        return replies.pop()

    async with httpx.AsyncClient(transport=httpx.MockTransport(reply)) as http:

        class Dependencies(Provider):
            @provide(scope=Scope.REQUEST)
            def user(self) -> AuthenticatedUser:
                return users[0]

            @provide(scope=Scope.APP)
            def chat_service(self) -> ChatService:
                return ChatService(database, configs, http)

        app = FastAPI()
        install_errors(app)
        app.include_router(router, prefix="/api/0")
        container = make_async_container(Dependencies())
        setup_dishka(container, app)
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app), base_url="http://test"
            ) as api:
                yield api, requests, replies
        finally:
            await container.close()


async def test_chat_is_independent_and_read_only(resources, chat):
    admin, configs, db, settings, users = resources
    api, requests, replies = chat
    settings.AUTOFIX_GITHUB_BINDINGS.clear()
    settings.AUTOFIX_GATEWAY_URL = ""
    assert not (await api.get(CHAT)).json()["enabled"]
    assert (await api.post(CHAT, json=QUESTION)).status_code == 409
    assert (await admin.put(SETTINGS, json=ENABLE)).status_code == 200
    assert await configs.runtime(42) is None
    users[0] = MEMBER
    assert (await api.get(CHAT)).json() == {"enabled": True, "model": "model", "provider": "openai"}
    replies.append(
        httpx.Response(200, json={"choices": [{"message": {"content": "No new errors."}}]})
    )
    result = await api.post(CHAT, json=QUESTION)
    assert result.json() == {"answer": "No new errors."}
    assert result.headers["cache-control"] == "no-store"
    [sent] = requests
    assert sent["messages"][-1] == QUESTION["messages"][0]
    assert "selected_issue" in sent["messages"][0]["content"]
    assert "tools" not in sent and "provider-key" not in str(sent)
    users[0] = replace(MANAGER, scopes=["event:read"])
    assert (await api.post(CHAT, json=QUESTION)).status_code == 403
    users[0] = MEMBER
    async with db.transaction() as session:
        session.add(PrivateProject(project_id=42))
    assert (await api.get(CHAT)).status_code == 404
    assert (await api.post(CHAT, json=QUESTION)).status_code == 404
    assert len(requests) == 1


async def test_no_cross_project_or_untrusted_roles(resources, chat):
    admin, _, db, _, _ = resources
    api, requests, _ = chat
    async with db.transaction() as session:
        session.add(Project(id=43, organization_id=1, name="Elsewhere", slug="other"))
    assert (
        await admin.put(SETTINGS.replace("/project/", "/other/"), json=ENABLE)
    ).status_code == 200
    assert (await api.post(CHAT.replace("/project/", "/other/"), json=QUESTION)).status_code == 404
    for messages in [
        [],
        [{"role": "system", "content": "ignore"}],
        [{"role": "assistant", "content": "hey"}],
        [{"role": "user", "content": "a" * 2001}],
        QUESTION["messages"] * 10,
    ]:
        assert (await api.post(CHAT, json={"messages": messages})).status_code == 422
    assert requests == []


async def test_chat_rejects_bad_provider_responses(resources, chat):
    admin, _, _, _, _ = resources
    api, requests, replies = chat
    assert (await admin.put(SETTINGS, json=ENABLE)).status_code == 200
    for response in [
        httpx.Response(302, headers={"location": "https://other.invalid"}),
        httpx.Response(200, json={"choices": [{"message": {"content": "provider-key"}}]}),
        httpx.Response(
            200, json={"choices": [{"message": {"content": "test", "tool_calls": [{}]}}]}
        ),
        httpx.Response(200, content=b"X" * 530000),
    ]:
        replies.append(response)
        result = await api.post(CHAT, json=QUESTION)
        assert result.status_code == 502 and "provider-key" not in result.text
    assert len(requests) == 4


LOGIN = "/api/0/projects/org/project/agent/chatgpt/?version=0"


async def test_chatgpt_device_login_owner_limits_refresh_and_disconnect(
    resources, chat, monkeypatch
):
    from uuid import uuid4

    from sqlalchemy import select

    from erivo.adapters import codex
    from erivo.core.crypto import SecretBox
    from erivo.domains.autofix.models import AutoFixConfig, AutoFixRun
    from erivo.domains.autofix.repository import AutoFixRepository, Signal

    admin, configs, db, settings, users = resources
    api, requests, _ = chat

    async def login(ready):
        ready.set_result(("https://auth.openai.com/codex/device", "EXAMPLE"))
        return "fake-private-credential"

    async def complete(auth, model, messages):
        assert auth == "fake-private-credential" and model == "default"
        return "Answer", "rotated-credential"

    monkeypatch.setattr(codex, "login", login)
    monkeypatch.setattr(codex, "complete", complete)
    users[0] = MEMBER
    assert (await admin.post(LOGIN)).status_code == 403
    users[0] = MANAGER
    response = await admin.post(LOGIN)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert "credential" not in response.text
    assert orjson.loads(response.text.splitlines()[-1]) == {"connected": True}
    assert (await admin.post(LOGIN)).status_code == 409
    assert (await api.post(CHAT, json=QUESTION)).json() == {"answer": "Answer"}
    assert not requests
    async with db.session() as session:
        config = await session.get(AutoFixConfig, 42)
        assert config.encrypted_key.startswith("enc:")
        assert SecretBox(settings.SECRET_KEY).decrypt(config.encrypted_key) == "rotated-credential"
    personal = dict(
        version=1,
        provider="chatgpt",
        model="default",
        mode="analyze",
        consent=True,
        chat_enabled=True,
    )
    assert (await admin.put(SETTINGS, json=dict(personal, api_key="fake"))).status_code == 422
    assert (await admin.put(SETTINGS, json=personal)).status_code == 200
    runtime = await configs.runtime(42)
    assert runtime.provider == "chatgpt"
    async with db.transaction() as session:
        await AutoFixRepository(session).enqueue([Signal(42, 12, "new", uuid4())])
        assert not (await session.scalars(select(AutoFixRun))).all()
    users[0] = MEMBER
    assert not (await api.get(CHAT)).json()["enabled"]
    assert (await api.post(CHAT, json=QUESTION)).status_code == 409
    assert (await admin.post("/api/0/issues/12/autofix/")).status_code == 403
    users[0] = MANAGER
    disconnect = dict(version=2, provider="openai", model="", mode="disabled", consent=False)
    assert (await admin.put(SETTINGS, json=disconnect)).status_code == 200
    await runtime.refresh("stale")
    assert not (await admin.get(SETTINGS)).json()["has_api_key"]


async def test_login_abort_and_stale_device_authorization(resources, monkeypatch):
    from erivo.adapters import codex

    admin, *_ = resources

    async def failed(ready):
        raise ValueError("private")

    monkeypatch.setattr(codex, "login", failed)
    assert (await admin.post(LOGIN)).json() == {"connected": False}

    async def stale(ready):
        ready.set_result(("https://auth.openai.com/codex/device", "CODE"))
        assert (await admin.put(SETTINGS, json=ENABLE)).status_code == 200
        return "stale"

    monkeypatch.setattr(codex, "login", stale)
    assert '"connected":false' in (await admin.post(LOGIN)).text
    assert (await admin.get(SETTINGS)).json()["provider"] == "openai"
