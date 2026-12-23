import asyncio
import re
from typing import Any, cast

import httpx
import orjson

from erivo.adapters import codex
from erivo.api.errors import DomainError
from erivo.domains.autofix.schemas import MODEL_PATTERN, AutoFixProvider, ModelDiscoveryIn
from erivo.domains.autofix.settings import ModelConfig

BASE_URLS = {
    "openai": "https://api.openai.com/v1",
    "openrouter": "https://openrouter.ai/api/v1",
    "anthropic": "https://api.anthropic.com/v1",
}
MAX_RESPONSE = 512 * 1024
MAX_CATALOG = 4 * 1024 * 1024


def _base_url(provider: AutoFixProvider, compatible_url: str | None) -> str:
    if provider != "compatible":
        return BASE_URLS[provider]
    if not compatible_url:
        raise ValueError
    return compatible_url.rstrip("/")


async def _read_json(response: httpx.Response, limit: int, key: str) -> dict[str, Any]:
    response.raise_for_status()
    if response.headers.get("content-encoding", "identity").lower() != "identity":
        raise ValueError
    result = bytearray()
    async for chunk in response.aiter_bytes():
        if len(result) + len(chunk) > limit:
            raise ValueError
        result.extend(chunk)
    data = orjson.loads(result)
    if not isinstance(data, dict) or "error" in data or key.encode() in orjson.dumps(data):
        raise ValueError
    return cast("dict[str, Any]", data)


async def discover(body: ModelDiscoveryIn, compatible_url: str | None) -> list[str]:
    if body.provider == "compatible" and (
        not compatible_url or body.compatible_url != compatible_url
    ):
        raise DomainError(409, "autofix_conflict", "Model endpoint changed, reload first")
    key = body.api_key.get_secret_value()
    url = _base_url(body.provider, compatible_url) + "/models"
    headers = {"Accept-Encoding": "identity"}
    if body.provider == "anthropic":
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
    else:
        headers["Authorization"] = f"Bearer {key}"
    try:
        async with (
            asyncio.timeout(10),
            httpx.AsyncClient(follow_redirects=False) as http,
            http.stream("GET", url, headers=headers) as response,
        ):
            data = await _read_json(response, MAX_CATALOG, key)
        models = data.get("data")
        if not isinstance(models, list):
            raise ValueError
        return sorted(
            {
                name
                for model in cast("list[Any]", models)
                if isinstance(model, dict)
                and isinstance(name := cast("dict[str, Any]", model).get("id"), str)
                and 0 < len(name) <= 200
                and re.fullmatch(MODEL_PATTERN, name)
            }
        )
    except (TimeoutError, httpx.HTTPError, httpx.InvalidURL, ValueError):
        raise DomainError(502, "autofix_provider", "Could not load models") from None


async def complete(
    http: httpx.AsyncClient, config: ModelConfig, payload: dict[str, Any], remaining: float = 90
) -> dict[str, Any]:
    if config.provider == "chatgpt":
        if config.refresh is None:
            raise ValueError
        async with asyncio.timeout(min(remaining, 90)):
            text, auth = await codex.complete(config.api_key, config.model, payload["messages"])
            if auth != config.api_key:
                await config.refresh(auth)
            return {"choices": [{"message": {"role": "assistant", "content": text}}]}
    limit = "max_completion_tokens" if config.provider == "openai" else "max_tokens"
    url = _base_url(config.provider, config.base_url) + "/chat/completions"
    headers = {"Authorization": f"Bearer {config.api_key}", "Accept-Encoding": "identity"}
    async with (
        asyncio.timeout(min(remaining, 90)),
        http.stream(
            "POST",
            url,
            headers=headers,
            json={**payload, "model": config.model, limit: 4096},
            follow_redirects=False,
            timeout=90,
        ) as response,
    ):
        data = await _read_json(response, MAX_RESPONSE, config.api_key)
    if not data.get("choices"):
        raise ValueError
    return data
