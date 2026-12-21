# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that each command-line driver names the format of its stream, the flags that ask for it,
and how it takes a tool server."""

from __future__ import annotations

from collections.abc import Callable

import json
from pathlib import Path

from substrate_language_models.command_line.responder import CommandLineResponder

from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers.responders import Responders


def test_each_harness_profile_streams() -> None:
    expected = {
        "claude": ("claude-stream-json", ("--output-format", "stream-json", "--verbose")),
        "codex": ("codex-json", ("--json",)),
        "cursor-agent": ("cursor-stream-json", ("--output-format", "stream-json")),
    }
    for name, (stream_format, flags) in expected.items():
        driver = cli_catalog.KNOWN_CLI_ADAPTERS[name]
        assert (driver.stream_format, driver.stream_flags) == (stream_format, flags)


def test_the_resolver_builds_a_streaming_responder(
    responders: Responders, sent_to_program: Callable[[str, str], tuple[list[str], str]]
) -> None:
    responder = responders.responder("codex", workspace="/tmp")
    assert isinstance(responder, CommandLineResponder) and responder.stream_format == "codex-json"
    arguments, stdin_text = sent_to_program("codex", "P")
    assert arguments[-1] == "--json" and stdin_text == "P"


def test_mcp_flags_per_driver(responders: Responders) -> None:
    responders.set_mcp_address("http://127.0.0.1:9999")
    url = "http://127.0.0.1:9999/api/session/s_1/mcp"
    flags = responders.mcp_flags("claude", "s_1")
    assert flags[0] == "--mcp-config"
    assert json.loads(flags[1]) == {"mcpServers": {"substrate": {"type": "http", "url": url}}}
    assert responders.mcp_flags("codex", "s_1") == ["-c", f'mcp_servers.substrate.url="{url}"']
    assert responders.mcp_flags("claude", None) == []
    assert responders.mcp_flags("kimi-k2.7-code:cloud", "s_1") == []
    responders.set_mcp_address(None)
    assert responders.mcp_flags("claude", "s_1") == []


def test_cursor_gets_mcp_only_in_a_per_session_sandbox(
    responders: Responders, tmp_path: Path
) -> None:
    responders.set_mcp_address("http://127.0.0.1:9999")
    sessions = tmp_path / "sessions"
    sandbox = sessions / "s_1" / "workspace"
    sandbox.mkdir(parents=True)
    picked = tmp_path / "my-repo"
    picked.mkdir()
    assert responders.mcp_flags("cursor-agent", "s_1", str(sandbox)) == ["--approve-mcps"]
    assert responders.mcp_flags("cursor-agent", "s_1", str(picked)) == []
    responders.write_mcp_config("cursor-agent", "s_1", str(sandbox))
    responders.write_mcp_config("cursor-agent", "s_1", str(picked))
    config = json.loads((sandbox / ".cursor" / "mcp.json").read_text())
    assert config == {
        "mcpServers": {"substrate": {"url": "http://127.0.0.1:9999/api/session/s_1/mcp"}}
    }
    assert not (picked / ".cursor").exists()
