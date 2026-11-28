"""Проверки MCP-инструментов и write-gating без реального API."""

from typing import Any

import pytest
from mcp.server.mcpserver.exceptions import ToolError

from errata.mcp.config import McpConfig
from errata.mcp.server import build_server
from errata.mcp.tools import McpTools


class FakeClient:
    def __init__(self, base_url: str, token: str, responses: dict[str, Any]) -> None:
        self.base_url = base_url
        self.token = token
        self.responses = responses
        self.calls: list[tuple[str, str, dict[str, Any] | None]] = []

    async def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        self.calls.append(("GET", path, params))
        return self.responses.get(path, [])

    async def put(self, path: str, body: dict[str, Any]) -> Any:
        self.calls.append(("PUT", path, body))
        return {"id": "1", "status": body.get("status", "unresolved")}

    async def post(self, path: str, body: dict[str, Any]) -> Any:
        self.calls.append(("POST", path, body))
        return {"id": 1, "body": body["body"]}

    async def __aenter__(self) -> "FakeClient":
        return self

    async def __aexit__(self, *args: object) -> None:
        return None


class FakeContext:
    def __init__(self, headers: dict[str, str] | None = None) -> None:
        self.headers = headers or {}


def config(**overrides: Any) -> McpConfig:
    values = {
        "base_url": "http://errata",
        "token": "env-token",
        "org": None,
        "project": None,
        "enable_writes": False,
        "transport": "stdio",
        "host": "127.0.0.1",
        "port": 8001,
    }
    values.update(overrides)
    return McpConfig(**values)


def install(monkeypatch: pytest.MonkeyPatch, responses: dict[str, Any]) -> list[FakeClient]:
    created: list[FakeClient] = []

    def factory(base_url: str, token: str) -> FakeClient:
        client = FakeClient(base_url, token, responses)
        created.append(client)
        return client

    monkeypatch.setattr("errata.mcp.tools.ErrataClient", factory)
    return created


async def test_list_projects_uses_org_and_token(monkeypatch: pytest.MonkeyPatch) -> None:
    clients = install(monkeypatch, {"/api/0/organizations/demo/projects/": [{"slug": "web"}]})
    tools = McpTools(config())

    result = await tools.list_projects(FakeContext(), org="demo")  # type: ignore[arg-type]

    assert result == [{"slug": "web"}]
    assert clients[0].token == "env-token"
    assert clients[0].calls[0][1] == "/api/0/organizations/demo/projects/"


async def test_authorization_header_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    clients = install(monkeypatch, {"/api/0/organizations/": []})
    tools = McpTools(config())

    await tools.list_organizations(
        FakeContext({"authorization": "Bearer request-token"})  # type: ignore[arg-type]
    )

    assert clients[0].token == "request-token"


async def test_org_scope_is_enforced(monkeypatch: pytest.MonkeyPatch) -> None:
    install(monkeypatch, {})
    tools = McpTools(config(org="demo"))

    with pytest.raises(ToolError):
        await tools.list_projects(FakeContext(), org="other")  # type: ignore[arg-type]


async def test_update_requires_a_field(monkeypatch: pytest.MonkeyPatch) -> None:
    install(monkeypatch, {})
    tools = McpTools(config())

    with pytest.raises(ToolError):
        await tools.update_issue(FakeContext(), issue_id=1)  # type: ignore[arg-type]


async def test_update_issue_maps_snake_case(monkeypatch: pytest.MonkeyPatch) -> None:
    clients = install(monkeypatch, {})
    tools = McpTools(config())

    result = await tools.update_issue(
        FakeContext(),  # type: ignore[arg-type]
        issue_id=7,
        org="demo",
        status="resolved",
        assigned_to="user:3",
    )

    assert result["status"] == "resolved"
    assert clients[0].calls[0][2] == {"status": "resolved", "assignedTo": "user:3"}


async def test_write_tools_are_absent_by_default() -> None:
    server = build_server(config())
    names = [tool.name for tool in await server.list_tools()]

    assert "update_issue" not in names
    assert "add_comment" not in names


async def test_write_tools_are_present_when_enabled() -> None:
    server = build_server(config(enable_writes=True))
    names = [tool.name for tool in await server.list_tools()]

    assert "update_issue" in names
    assert "add_comment" in names
