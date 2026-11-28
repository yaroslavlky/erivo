"""Настройки MCP-процесса, независимые от настроек backend."""

import os
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class McpConfig:
    base_url: str
    token: str | None
    org: str | None
    project: str | None
    enable_writes: bool
    transport: str
    host: str
    port: int

    @classmethod
    def from_env(cls) -> "McpConfig":
        return cls(
            base_url=os.getenv("ERRATA_URL", "http://127.0.0.1:8000").rstrip("/"),
            token=os.getenv("ERRATA_TOKEN") or None,
            org=os.getenv("MCP_ORG") or None,
            project=os.getenv("MCP_PROJECT") or None,
            enable_writes=os.getenv("MCP_ENABLE_WRITES", "").lower() in ("1", "true", "yes"),
            transport=os.getenv("MCP_TRANSPORT", "streamable-http"),
            host=os.getenv("MCP_HOST", "127.0.0.1"),
            port=int(os.getenv("MCP_PORT", "8001")),
        )
