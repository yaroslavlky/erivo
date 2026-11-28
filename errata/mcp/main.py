"""Точка входа MCP-сервера."""

import argparse

from errata.mcp.config import McpConfig
from errata.mcp.server import build_server


def main(argv: list[str] | None = None) -> None:
    config = McpConfig.from_env()
    parser = argparse.ArgumentParser(prog="errata mcp")
    parser.add_argument(
        "--transport",
        choices=["stdio", "streamable-http", "sse"],
        default=config.transport,
    )
    parser.add_argument("--host", default=config.host)
    parser.add_argument("--port", type=int, default=config.port)
    args = parser.parse_args(argv)

    server = build_server(config)
    if args.transport == "stdio":
        server.run("stdio")
        return
    server.run(
        args.transport,
        host=args.host,
        port=args.port,
        streamable_http_path="/mcp",
        stateless_http=True,
    )
