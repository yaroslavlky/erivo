"""HTTP-клиент MCP к management API Errata."""

from typing import Any

import httpx
from mcp.server.mcpserver.exceptions import ToolError


class ErrataApiError(ToolError):
    pass


class ErrataClient:
    def __init__(self, base_url: str, token: str, timeout: float = 20.0) -> None:
        self._client = httpx.AsyncClient(
            base_url=base_url,
            headers={
                "Authorization": f"Bearer {token}",
                "X-Errata-Client": "mcp",
            },
            timeout=timeout,
        )

    async def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        return await self._request("GET", path, params=params)

    async def put(self, path: str, body: dict[str, Any]) -> Any:
        return await self._request("PUT", path, json=body)

    async def post(self, path: str, body: dict[str, Any]) -> Any:
        return await self._request("POST", path, json=body)

    async def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        try:
            response = await self._client.request(method, path, **kwargs)
        except httpx.RequestError as exc:
            raise ErrataApiError(f"Errata API unavailable: {type(exc).__name__}") from exc

        if response.status_code >= 400:
            detail = response.text[:500]
            try:
                payload = response.json()
            except ValueError:
                payload = None
            if isinstance(payload, dict) and payload.get("detail"):
                detail = str(payload["detail"])
            raise ErrataApiError(f"Errata API {response.status_code}: {detail}")
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    async def aclose(self) -> None:
        await self._client.aclose()

    async def __aenter__(self) -> "ErrataClient":
        return self

    async def __aexit__(self, *args: object) -> None:
        await self.aclose()
