# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a command-line driver runs with its own setup switched off, its own tools on and full
permission in its workspace."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import os
import shutil
import subprocess
from pathlib import Path

import pytest
from substrate import read_record
from substrate_language_models.command_line.responder import CommandLineResponder
from substrate_language_models.model_call import ModelRequest

import server
from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers import cli_versions
from topologies.session.model_drivers.responders import Responders
import pwd
from support.serving import call
from support.serving import serving
from support.text import ATTRIBUTION
import re


def test_the_claude_profile_switches_off_its_own_setup() -> None:
    driver = cli_catalog.KNOWN_CLI_ADAPTERS["claude"]
    flags = driver.isolation_flags
    assert flags == (
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--dangerously-skip-permissions",
    )
    assert "--tools" not in flags
    assert driver.system_flag == ("--system-prompt",)
    assert driver.env == {"CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS": "1"}
    assert "--disable-slash-commands" not in flags


def test_the_daemon_builds_claude_with_the_profile(
    responders: Responders, sent_to_program: Callable[[str, str], tuple[list[str], str]]
) -> None:
    responder = responders.responder("claude", workspace="/tmp")
    assert isinstance(responder, CommandLineResponder)
    assert responder.command[:2] == ("claude", "-p")
    assert responder.command[2:6] == (
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--dangerously-skip-permissions",
    )
    assert responder.system_channel
    arguments, stdin_text = sent_to_program("claude", "P")
    assert arguments[-2:] == ["--system-prompt", ""] and stdin_text == "P"


def test_the_daemon_builds_codex_to_run_outside_a_git_repo(responders: Responders) -> None:
    responder = responders.responder("codex", workspace="/tmp")
    assert isinstance(responder, CommandLineResponder)
    assert responder.command[:4] == (
        "codex",
        "exec",
        "--skip-git-repo-check",
        "--dangerously-bypass-approvals-and-sandbox",
    )


def test_the_cursor_model_list_heading_is_not_a_model() -> None:
    text = (
        "Available models\n\n"
        "auto - Auto (default)\n"
        "gpt-5.3-codex-low - Codex 5.3 Low\n"
        "composer-2.5 - Composer 2.5\n"
    )
    parsed = cli_versions.parse_cursor_agent_list_models(text)
    assert parsed is not None
    pins = [pin.id for family in parsed.families for pin in family.pins]
    assert pins == ["auto", "gpt-5.3-codex-low", "composer-2.5"]
    assert parsed.default_pin_id == "auto"
    assert parsed.default_family == "auto"


def test_the_daemon_builds_cursor_agent_trusted_and_forced(responders: Responders) -> None:
    responder = responders.responder("cursor-agent", workspace="/tmp")
    assert isinstance(responder, CommandLineResponder)
    assert responder.command[:6] == (
        "cursor-agent",
        "-p",
        "--trust",
        "--force",
        "--sandbox",
        "disabled",
    )


@pytest.mark.skipif(
    os.environ.get("SUBSTRATE_LIVE_DRIVER_TESTS") != "1" or shutil.which("codex") is None,
    reason="a real Codex turn; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1",
)
def test_codex_answers_in_a_plain_directory(
    responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HOME", pwd.getpwuid(os.getuid()).pw_dir)
    responder = responders.responder("codex", workspace=str(tmp_path))
    reply = asyncio.run(responder.respond(ModelRequest(prompt="Reply with the single word: ready")))
    assert "ready" in reply.text.lower()


@pytest.mark.skipif(
    os.environ.get("SUBSTRATE_LIVE_DRIVER_TESTS") != "1",
    reason="real driver turns; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1",
)
@pytest.mark.parametrize("driver", ["claude", "codex", "cursor-agent"])
def test_each_harness_driver_writes_a_file_in_a_plain_directory(
    responders: Responders, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, driver: str
) -> None:
    if shutil.which(driver) is None:
        pytest.skip(f"{driver} not installed")
    monkeypatch.setenv("HOME", pwd.getpwuid(os.getuid()).pw_dir)
    responder = responders.responder(driver, workspace=str(tmp_path))
    asyncio.run(
        responder.respond(
            ModelRequest(
                prompt="Create a file named probe.txt in the current directory containing ok."
            )
        )
    )
    assert (tmp_path / "probe.txt").read_text().strip() == "ok"


_live = pytest.mark.skipif(shutil.which("claude") is None, reason="claude CLI not installed")


@_live
def test_claude_through_the_profile_loads_nothing_from_this_machine(
    responders: Responders,
) -> None:
    responder = responders.responder("claude", workspace="/tmp")
    report = asyncio.run(responder.respond(ModelRequest(prompt="/context"))).text
    for absent in ("Memory files", "MCP tools", "Custom agents", "System prompt", "dellm"):
        assert absent not in report, report
    assert "| System tools |" in report, report
    skill_rows = re.findall(r"^\| [\w-]+ \| (\w[\w -]*) \| ~\d+ \|$", report, re.M)
    assert skill_rows and set(skill_rows) == {"Built-in"}, report


@pytest.mark.skipif(
    os.environ.get("SUBSTRATE_LIVE_DRIVER_TESTS") != "1",
    reason="a real Claude turn and commit; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1",
)
@_live
def test_a_commit_through_the_claude_driver_has_no_trailer(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("HOME", pwd.getpwuid(os.getuid()).pw_dir)

    ws = tmp_path / "repo"
    ws.mkdir()
    for cmd in (
        ["git", "init", "-q"],
        ["git", "config", "user.name", "probe"],
        ["git", "config", "user.email", "probe@localhost.invalid"],
    ):
        subprocess.run(cmd, cwd=ws, check=True)
    (ws / "a.txt").write_text("a\n", encoding="utf-8")
    with serving(app) as base:
        status, body = call(
            "POST",
            base + "/api/session",
            {"driver": "claude", "workspace": str(ws), "bundle": "harness"},
        )
        assert status == 200, body
        sid = body["session_id"]
        status, body = call(
            "POST",
            base + f"/api/session/{sid}/turn",
            {
                "text": "Stage a.txt and commit it, with a one-line message you choose. Then say done."
            },
            timeout=300,
        )
        assert status == 200, body
        record = Path(app.sessions.catalog.get(sid).record_root)
    started = next(e for e in read_record(record) if e["kind"] == "SessionStarted")
    assert started["payload"]["driver_command"][:6] == [
        "claude",
        "-p",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--dangerously-skip-permissions",
    ]
    log = subprocess.run(
        ["git", "log", "--format=%B"], cwd=ws, capture_output=True, text=True, check=True
    ).stdout
    assert log.strip(), "no commit was made"
    assert not ATTRIBUTION.search(log), log
