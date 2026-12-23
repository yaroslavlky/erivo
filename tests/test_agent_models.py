from dataclasses import replace

import httpx
import pytest
from test_autofix_settings import MANAGER, MEMBER, SETTINGS
from test_autofix_settings import resources as resources

MODELS = "/api/0/projects/org/project/agent/models/"
KEY = "discovery-only-key"
BODY = {"provider": "openai", "api_key": KEY}


@pytest.fixture
def provider(monkeypatch):
    requests, replies = [], []

    async def send(self, request):
        requests.append(request)
        return replies.pop(0)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", send)
    return requests, replies


@pytest.mark.parametrize(
    "name,url",
    [
        ("openai", "https://api.openai.com/v1/models"),
        ("anthropic", "https://api.anthropic.com/v1/models"),
        ("openrouter", "https://openrouter.ai/api/v1/models"),
        ("compatible", "http://local.test/v1/models"),
    ],
)
async def test_discovery_only_returns_usable_ids_and_does_not_store_key(
    resources, provider, name, url
):
    api, _, _, settings, _ = resources
    settings.AUTOFIX_COMPATIBLE_URL = "http://local.test/v1"
    requests, replies = provider
    data = [{"id": model} for model in ["test/one:1", "test/one:1", "bad id", "model", "a" * 201]]
    replies.append(httpx.Response(200, json={"data": data, "private": "do not forward"}))
    body = {**BODY, "provider": name, "compatible_url": settings.AUTOFIX_COMPATIBLE_URL}
    response = await api.post(MODELS, json=body)
    assert response.status_code == 200 and response.json() == ["model", "test/one:1"]
    assert response.headers["cache-control"] == "no-store"
    (request,) = requests
    assert request.method == "GET" and request.url == url
    if name == "anthropic":
        assert request.headers["x-api-key"] == KEY
        assert request.headers["anthropic-version"] == "2023-06-01"
        assert "authorization" not in request.headers
    else:
        assert request.headers["authorization"] == "Bearer " + KEY
    assert not (await api.get(SETTINGS)).json()["has_api_key"]


async def test_discovery_requires_permission_fresh_key_and_confirmed_recipient(resources, provider):
    api, _, _, settings, current = resources
    for user in [MEMBER, replace(MANAGER, scopes=["project:read"])]:
        current[0] = user
        assert (await api.post(MODELS, json=BODY)).status_code == 403
    current[0] = MANAGER
    for value in [None, "", "enc:bad", "bad\n"]:
        response = await api.post(MODELS, json={**BODY, "api_key": value})
        assert response.status_code == 422
    body = {**BODY, "provider": "compatible"}
    assert (await api.post(MODELS, json=body)).status_code == 409
    settings.AUTOFIX_COMPATIBLE_URL = "https://models.test/v1"
    for url in [None, "https://other.test/v1"]:
        assert (await api.post(MODELS, json={**body, "compatible_url": url})).status_code == 409
    assert not provider[0]


async def test_discovery_rejects_redirects_oversized_and_sensitive_responses(resources, provider):
    api = resources[0]
    requests, replies = provider
    replies.extend(
        [
            httpx.Response(302, headers={"location": "https://other.test"}),
            httpx.Response(401, text=KEY),
            httpx.Response(200, json={"data": [{"id": KEY}]}),
            httpx.Response(200, json={"data": [], "extra": "x" * (4 * 1024 * 1024)}),
            httpx.Response(200, json={"unexpected": True}),
        ]
    )
    for _ in range(len(replies)):
        response = await api.post(MODELS, json=BODY)
        assert response.status_code == 502 and KEY not in response.text
    assert len(requests) == 5
