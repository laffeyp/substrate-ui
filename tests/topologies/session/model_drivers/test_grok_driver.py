# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the third driver is Grok Build, that no driver types a model or a level, that a list
which cannot be read gives an empty tree with its reason, and that Grok's recorded stream parses."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import msgspec
import pytest
from substrate_language_models.command_line.stream_parsers import (
    CURSOR_STREAM_JSON,
    StreamText,
    StreamThinking,
    StreamToolCall,
    StreamToolResult,
    StreamUsage,
    parser_for,
)

from backend.drivers import login
from topologies.session.model_drivers import cli_catalog, cli_versions
from topologies.session.model_drivers.driver import Driver

_STREAMS = Path(__file__).resolve().parents[3] / "fixtures" / "grok_streams"


def test_the_drivers_are_claude_codex_and_grok() -> None:
    assert list(cli_catalog.KNOWN_CLI_ADAPTERS) == ["claude", "codex", "grok"]


def test_no_driver_types_a_model_or_a_level() -> None:
    for field in ("versions", "default_family", "reasoning_levels"):
        assert field not in Driver.__struct_fields__
    for driver in cli_catalog.KNOWN_CLI_ADAPTERS.values():
        assert driver.list_command


def test_grok_runs_one_call_and_signs_in_with_its_own_commands() -> None:
    grok = cli_catalog.KNOWN_CLI_ADAPTERS["grok"]
    assert grok.command == ("grok", "-p", "--always-approve")
    assert grok.stream_format == CURSOR_STREAM_JSON
    assert grok.stream_flags == ("--output-format", "stream-json")
    assert grok.login_command == ("grok", "login", "--device-auth")
    assert grok.logout_command == ("grok", "logout")
    assert grok.status_command == ("grok", "whoami")
    assert grok.list_command == ("grok", "agent", "stdio")


def test_grok_lists_with_initialize_then_session_new() -> None:
    requests = [
        msgspec.json.decode(line)
        for line in cli_catalog.KNOWN_CLI_ADAPTERS["grok"].list_input.splitlines()
    ]
    assert [request["method"] for request in requests] == ["initialize", "session/new"]


def _whoami_says(monkeypatch: pytest.MonkeyPatch, said: str) -> object:
    def run(command: tuple[str, ...], **_: object) -> subprocess.CompletedProcess[str]:
        assert command == ("grok", "whoami")
        return subprocess.CompletedProcess(command, 0, said, said)

    monkeypatch.setattr(login.subprocess, "run", run)
    return login.cli_status("grok")["authed"]


def test_grok_whoami_not_logged_in_reads_signed_out(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _whoami_says(monkeypatch, "Not logged in\n") is False


def test_grok_whoami_logged_in_reads_signed_in(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _whoami_says(monkeypatch, "Logged in as someone@example.invalid\n") is True


def test_grok_effort_adds_reasoning_effort() -> None:
    command = ["grok", "-p", "--always-approve", "-m", "grok-4.7"]
    assert cli_versions.effort_argv("grok", "high", command) == [
        *command,
        "--reasoning-effort",
        "high",
    ]
    assert cli_versions.effort_argv("grok", "off", command) == command


def test_a_list_that_cannot_be_read_gives_an_empty_tree_with_its_reason(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    failing = Driver(name="grok", list_command=(sys.executable, "-c", "import sys; sys.exit(3)"))
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, "grok", failing)
    tree = cli_versions.CliVersions().probe("grok")
    assert tree.families == ()
    assert tree.default_family is None
    assert tree.source is cli_versions.ListSource.UNREAD
    assert tree.unread


def _items(name: str) -> list[object]:
    parser = parser_for(CURSOR_STREAM_JSON)
    lines = (_STREAMS / name).read_text(encoding="utf-8").splitlines()
    return [item for line in lines for item in parser.feed(line)]


def test_grok_reply_stream_parses_text_and_thinking() -> None:
    items = _items("grok-p-stream-json-reply-2026-12-29.jsonl")
    thinking = "".join(item.text for item in items if isinstance(item, StreamThinking))
    assert thinking.startswith("The user wants a single word reply")
    assert [item.text for item in items if isinstance(item, StreamText)] == ["ok"]
    assert isinstance(items[-1], StreamUsage)
    assert items[-1].completion_tokens == 30


def test_grok_tool_call_stream_parses_one_call_and_its_result() -> None:
    items = _items("grok-p-stream-json-tool-call-2026-12-29.jsonl")
    calls = [item for item in items if isinstance(item, StreamToolCall)]
    results = [item for item in items if isinstance(item, StreamToolResult)]
    assert [call.tool for call in calls] == ["read"]
    assert [result.call_id for result in results] == [calls[0].call_id]
    assert results[0].ok
    assert '"content": "hello\\n"' in results[0].output
