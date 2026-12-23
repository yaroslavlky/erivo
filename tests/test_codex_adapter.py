import asyncio
import sys
from pathlib import Path

import pytest

from erivo.adapters import codex

_AUTH = '{"tokens":{"access_token":"fake-access","refresh_token":"fake-refresh"}}'
_MESSAGES = [
    {"role": "system", "content": "System prompt"},
    {"role": "user", "content": "Message text"},
]


@pytest.fixture
def cli(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("PATH", str(tmp_path))
    monkeypatch.setenv("OPENAI_API_KEY", "never-inherit")
    executable = tmp_path / "codex"
    executable.write_text(
        f"#!{sys.executable}\nauth = {_AUTH!r}\n"
        + """
import json, os, sys, time, tomllib
from pathlib import Path

def send(**event):
    print(json.dumps(event), flush=True)

home = Path(os.environ["CODEX_HOME"])
assert home == Path.home() == Path.cwd().parent
assert not home.stat().st_mode & 0o077
assert "OPENAI_API_KEY" not in os.environ
assert not list(Path.cwd().iterdir())
config = tomllib.loads((home / "config.toml").read_text())
assert config["permissions"]["isolated"]["filesystem"][":root"] == "deny"
assert not config["features"]["shell_tool"]
assert not config["features"]["plugins"]
file = home / "auth.json"
path = Path(__file__).parent
(path / "home").write_text(str(home))
mode = (path / "mode").read_text()
if sys.argv[1] == "app-server":
    assert json.loads(input())["method"] == "initialize"
    send(id=1, result={})
    assert json.loads(input())["method"] == "initialized"
    request = json.loads(input())
    assert request["method"] == "account/login/start"
    assert request["params"]["type"] == "chatgptDeviceCode"
    url = "https://auth.openai.com/codex/device"
    send(id=2, result=dict(userCode="ABCD-EFGH", loginId="session",
                           verificationUrl=url if mode!="bad-url" else url+".invalid"))
    if mode == "wait":
        time.sleep(20)
    file.write_text(auth)
    send(method="account/login/completed",
         params=dict(loginId="wrong" if mode == "wrong-id" else "session", success=True))
else:
    assert sys.argv[1] == "exec" and "--ephemeral" in sys.argv
    assert "--model=default" not in sys.argv
    assert file.read_text() == auth and auth not in str(sys.argv)
    assert "System prompt" in (home / "prompt.md").read_text()
    assert json.load(sys.stdin) == [dict(role="user",content="Message text")]
    file.write_text(auth.replace("fake","updated"))
    if mode=="tools":
        send(type="item.completed", item=dict(type="command_execution"))
    send(type="item.completed", item=dict(type="agent_message",
         text="x"*600000 if mode=="large" else "answer"))
    if mode!="incomplete":
        send(type="turn.completed")
    if mode=="failed":
        sys.exit(1)
"""
    )
    executable.chmod(0o700)
    (tmp_path / "mode").write_text("ok")
    return tmp_path


def assert_cleaned(cli: Path) -> None:
    assert not Path((cli / "home").read_text()).exists()


async def test_device_login_and_completion(cli):
    ready = asyncio.get_running_loop().create_future()
    assert await codex.login(ready) == _AUTH
    assert ready.result() == ("https://auth.openai.com/codex/device", "ABCD-EFGH")
    assert_cleaned(cli)
    assert await codex.complete(_AUTH, "default", _MESSAGES) == (
        "answer",
        _AUTH.replace("fake", "updated"),
    )
    assert_cleaned(cli)


@pytest.mark.parametrize("mode", ["wrong-id", "bad-url"])
async def test_refuse_mismatched_login(cli, mode):
    (cli / "mode").write_text(mode)
    ready = asyncio.get_running_loop().create_future()
    with pytest.raises(ValueError):
        await codex.login(ready)
    if mode == "bad-url":
        assert not ready.done()


async def test_cancel_pending_login(cli):
    (cli / "mode").write_text("wait")
    ready = asyncio.get_running_loop().create_future()
    task = asyncio.create_task(codex.login(ready))
    await asyncio.wait_for(ready, timeout=5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert_cleaned(cli)


@pytest.mark.parametrize("mode", ["tools", "large", "incomplete", "failed"])
async def test_fail_closed(cli, mode):
    (cli / "mode").write_text(mode)
    with pytest.raises(ValueError):
        await codex.complete(_AUTH, "custom", _MESSAGES)
    assert_cleaned(cli)
