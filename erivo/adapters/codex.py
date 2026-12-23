"""One private Codex home per device login or text-only request."""

import asyncio
import os
import re
import shutil
import signal
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, cast

import orjson

_LIMIT = 512 * 1024
# A read-only workspace alone still lets shell tools read host files.
_CONFIG = """
cli_auth_credentials_store = "file"
forced_login_method = "chatgpt"
approval_policy = "never"
default_permissions = "isolated"
permissions.isolated.filesystem = { ":root" = "deny" }
project_doc_max_bytes = 0
web_search = "disabled"
skills.bundled.enabled = false
include_environment_context = false
[features]
shell_tool = false
shell_snapshot = false
unified_exec = false
apply_patch_freeform = false
view_image = false
image_generation = false
code_mode = false
apps = false
plugins = false
browser_use = false
computer_use = false
hooks = false
multi_agent = false
goals = false
send_async_message = false
send_message_to_user_async = false
skip_host_skill_discovery = true
statsig_gates = false
"""
_Events = AsyncIterator[dict[str, Any]]
_DEVICE_URL = "https://auth.openai.com/codex/device"


def _prepare(home: Path, auth: str, instruction: str) -> None:
    config = _CONFIG
    if auth:
        (home / "auth.json").write_text(auth)
        (home / "prompt.md").write_text(instruction)
        config = 'model_instructions_file = "prompt.md"\n' + config
    (home / "config.toml").write_text(config)
    (home / "workspace").mkdir()


def _credentials(home: Path) -> str:
    with (home / "auth.json").open("rb") as file:
        raw = file.read(65537)
    if len(raw) > 65536:
        raise ValueError
    data = _object(orjson.loads(raw))
    tokens = _object(data.get("tokens"))
    if (
        data.get("OPENAI_API_KEY")
        or not tokens.get("access_token")
        or not tokens.get("refresh_token")
    ):
        raise ValueError
    return raw.decode()


def _object(value: object) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError
    return cast("dict[str, Any]", value)


@asynccontextmanager
async def _session(
    *args: str, auth: str = "", instruction: str = ""
) -> AsyncGenerator[tuple[Path, asyncio.StreamWriter, _Events]]:
    binary = shutil.which("codex")
    if not binary:
        raise ValueError
    temp = TemporaryDirectory()
    home = Path(temp.name)
    try:
        await asyncio.to_thread(_prepare, home, auth, instruction)
        proc = await asyncio.create_subprocess_exec(
            binary,
            *args,
            env={
                "HOME": temp.name,
                "CODEX_HOME": temp.name,
                "PATH": f"{Path(binary).parent}:/usr/bin:/bin",
            },
            cwd=home / "workspace",
            start_new_session=True,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            limit=_LIMIT,
        )
        try:
            if proc.stdin is None:
                raise ValueError
            yield home, proc.stdin, _events(proc)
        finally:
            # npm distributions run a Node wrapper and a native subprocess.
            if proc.returncode is None:
                with suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGKILL)
                await proc.communicate()
    except (OSError, ValueError):
        raise ValueError("Codex request failed") from None
    finally:
        await asyncio.to_thread(temp.cleanup)


async def _events(proc: asyncio.subprocess.Process) -> AsyncIterator[dict[str, Any]]:
    if proc.stdout is None:
        raise ValueError
    remaining = 2 * _LIMIT
    async for line in proc.stdout:
        remaining -= len(line)
        if remaining < 0:
            raise ValueError
        yield _object(orjson.loads(line))
    if await proc.wait():
        raise ValueError


async def _rpc(
    writer: asyncio.StreamWriter,
    events: _Events,
    request_id: int,
    method: str,
    params: dict[str, Any],
) -> dict[str, Any]:
    request = {"id": request_id, "method": method, "params": params}
    writer.write(orjson.dumps(request) + b"\n")
    await writer.drain()
    async for event in events:
        if event.get("id") == request_id:
            return _object(event.get("result"))
    raise ValueError


async def login(ready: asyncio.Future[tuple[str, str]]) -> str:
    async with _session("app-server", "--listen", "stdio://") as (home, writer, events):
        await _rpc(
            writer, events, 1, "initialize", {"clientInfo": {"name": "erivo", "version": "1"}}
        )
        writer.write(b'{"method":"initialized"}\n')
        login = await _rpc(writer, events, 2, "account/login/start", {"type": "chatgptDeviceCode"})
        code, login_id = login.get("userCode"), login.get("loginId")
        if (
            login.get("verificationUrl") != _DEVICE_URL
            or not isinstance(code, str)
            or not re.fullmatch(r"[A-Za-z0-9-]{4,32}", code)
            or not isinstance(login_id, str)
            or not login_id
            or ready.done()
        ):
            raise ValueError
        ready.set_result((_DEVICE_URL, code))
        async for event in events:
            if event.get("method") == "account/login/completed":
                result = _object(event.get("params"))
                if result.get("loginId") != login_id or result.get("success") is not True:
                    raise ValueError
                return await asyncio.to_thread(_credentials, home)
        raise ValueError


async def complete(auth: str, model: str, messages: list[dict[str, str]]) -> tuple[str, str]:
    if not auth or not messages:
        raise ValueError
    instruction = "Answer the last user message in the supplied JSON conversation. Use no tools."
    if messages[0]["role"] == "system":
        instruction += "\n" + messages[0]["content"]
        messages = messages[1:]
    args = ["exec", "--ephemeral", "--skip-git-repo-check", "--strict-config", "--json"]
    if model != "default":
        args.append(f"--model={model}")
    async with _session(*args, "-", auth=auth, instruction=instruction) as (home, writer, events):
        writer.write(orjson.dumps(messages))
        await writer.drain()
        writer.close()
        text = ""
        completed = False
        async for event in events:
            if event.get("type") == "turn.completed":
                completed = True
            elif event.get("type") == "item.completed":
                item = _object(event.get("item"))
                if item.get("type") == "agent_message":
                    text = item.get("text", "")
                elif item.get("type") not in ("reasoning", "error"):
                    raise ValueError
        if not completed or not isinstance(text, str) or not text.strip():
            raise ValueError
        return text, await asyncio.to_thread(_credentials, home)
