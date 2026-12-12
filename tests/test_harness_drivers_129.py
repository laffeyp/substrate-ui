# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 129: harness drivers stream their tool calls and take Substrate's tools over MCP.

Each harness profile names its stream format and flags (kernel K283) and how its CLI takes an MCP
server (kernel K284). The daemon's `POST /api/session/<id>/mcp` hands JSON-RPC to the kernel.
"""

from __future__ import annotations

import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest
from _serving import call, serving
from substrate_boundary import CommandLineResponder

import server
from daemon import paths
from daemon.drivers import cli_adapters
from daemon.drivers import resolver


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as url:
        yield url


def test_each_harness_profile_streams() -> None:
    expected = {
        "claude": ("claude-stream-json", ["--output-format", "stream-json", "--verbose"]),
        "codex": ("codex-json", ["--json"]),
        "cursor-agent": ("cursor-stream-json", ["--output-format", "stream-json"]),
    }
    for name, (fmt, flags) in expected.items():
        profile = cli_adapters.KNOWN_CLI_ADAPTERS[name]
        assert (profile["stream_format"], profile["stream_flags"]) == (fmt, flags)


def test_the_resolver_builds_a_streaming_responder(app: server.App) -> None:
    responder = resolver.daemon_driver_resolver(app, "codex", workspace="/tmp")
    assert isinstance(responder, CommandLineResponder) and responder.stream_format == "codex-json"
    # Kernel K348: the prompt goes on standard input; the stream flags end the command line.
    argv, stdin_text = responder._call("P", "")
    assert argv[-1] == "--json" and stdin_text == "P"


def test_mcp_flags_per_driver(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app.mcp_base = "http://127.0.0.1:9999"
    url = "http://127.0.0.1:9999/api/session/s_1/mcp"
    flags = resolver.mcp_flags(app, "claude", "s_1")
    assert flags[0] == "--mcp-config"
    assert json.loads(flags[1]) == {"mcpServers": {"substrate": {"type": "http", "url": url}}}
    assert resolver.mcp_flags(app, "codex", "s_1") == ["-c", f'mcp_servers.substrate.url="{url}"']
    # No session, no TCP address, or an Ollama model: no MCP.
    assert resolver.mcp_flags(app, "claude", None) == []
    assert resolver.mcp_flags(app, "kimi-k2.7-code:cloud", "s_1") == []
    app.mcp_base = None
    assert resolver.mcp_flags(app, "claude", "s_1") == []


def test_cursor_gets_mcp_only_in_a_per_session_sandbox(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """cursor-agent reads MCP servers only from `.cursor/mcp.json` in its workspace (a parent
    folder's was not read, tested 2026-10-10). Substrate writes that file only where Substrate
    alone works: a per-session sandbox. A folder the operator picked gets the stream only."""
    app.mcp_base = "http://127.0.0.1:9999"
    sessions = tmp_path / "sessions"
    monkeypatch.setattr(paths, "sessions_base", lambda: sessions)
    sandbox = sessions / "s_1" / "workspace"
    sandbox.mkdir(parents=True)
    picked = tmp_path / "my-repo"
    picked.mkdir()
    assert resolver.mcp_flags(app, "cursor-agent", "s_1", str(sandbox)) == ["--approve-mcps"]
    assert resolver.mcp_flags(app, "cursor-agent", "s_1", str(picked)) == []
    resolver.write_mcp_config(app, "cursor-agent", "s_1", str(sandbox))
    resolver.write_mcp_config(app, "cursor-agent", "s_1", str(picked))
    config = json.loads((sandbox / ".cursor" / "mcp.json").read_text())
    assert config == {
        "mcpServers": {"substrate": {"url": "http://127.0.0.1:9999/api/session/s_1/mcp"}}
    }
    assert not (picked / ".cursor").exists()


def test_the_mcp_endpoint(app: server.App, base: str) -> None:
    status, body = call(
        "POST",
        base + "/api/session/s_nope/mcp",
        {"jsonrpc": "2.0", "id": 1, "method": "initialize"},
    )
    assert status == 404, body
    _s, created = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = created["session_id"]
    status, body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    )
    assert status == 200 and body["result"]["serverInfo"]["name"] == "substrate"
    status, _body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    assert status == 202
    # No harness step is running, so a call is refused, not left waiting.
    status, body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "write_file", "arguments": {}},
        },
    )
    assert status == 200 and body["error"]["code"] == -32000


def test_the_mcp_endpoint_answers_400_to_a_body_that_is_not_json(
    app: server.App, base: str
) -> None:
    _s, created = call("POST", base + "/api/session", {"driver": "deterministic"})
    session_id = created["session_id"]
    with pytest.raises(HTTPError) as caught:
        urlopen(Request(base + f"/api/session/{session_id}/mcp", data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
        assert "not JSON" in json.loads(caught.value.read())["error"]


def test_the_daemon_knows_its_address(app: server.App, base: str) -> None:
    assert app.mcp_base == base.rstrip("/")
