# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session` verb's subverbs (ls, end, rm, set-name), each run against a daemon served in this
process: the daemon receives the HTTP request and its registry state carries the assertion."""

from __future__ import annotations

import pytest
import server
from click.testing import CliRunner

from command_line import daemon_client
from command_line.__main__ import main
from command_line.console import EXIT_CONFIG
from topologies.session.session_management.session_catalog.manifest import SessionStatus

pytestmark = pytest.mark.usefixtures("daemon")


def _create(name: str) -> str:
    session = daemon_client.create_session(driver="deterministic", name=name)
    return str(session["session_id"])


def test_session_ls_shows_a_created_session() -> None:
    session_id = _create("ls-target")
    result = CliRunner().invoke(main, ["session", "ls"])
    assert result.exit_code == 0, result.output
    assert session_id in result.output
    assert "ls-target" in result.output


def test_session_end_by_name(daemon: server.App) -> None:
    session_id = _create("end-me")
    result = CliRunner().invoke(main, ["session", "end", "end-me"])
    assert result.exit_code == 0, result.output
    assert daemon.sessions.catalog.get(session_id).status == SessionStatus.ENDED


def test_session_end_unknown_name_exits_config() -> None:
    result = CliRunner().invoke(main, ["session", "end", "no-such-name"])
    assert result.exit_code == EXIT_CONFIG
    assert "no session named" in result.output


def test_session_rm_recent_without_force_refuses() -> None:
    _create("rm-recent")
    result = CliRunner().invoke(main, ["session", "rm", "rm-recent"])
    assert result.exit_code == EXIT_CONFIG
    assert "--force" in result.output


def test_session_rm_with_force_deletes(daemon: server.App) -> None:
    session_id = _create("rm-forced")
    assert daemon.sessions.catalog.get(session_id) is not None
    result = CliRunner().invoke(main, ["session", "rm", "rm-forced", "--force"])
    assert result.exit_code == 0, result.output
    assert daemon.sessions.catalog.get(session_id) is None


def test_session_set_name_renames(daemon: server.App) -> None:
    session_id = _create("old-name")
    result = CliRunner().invoke(main, ["session", "set-name", session_id, "new-name"])
    assert result.exit_code == 0, result.output
    assert daemon.sessions.catalog.get(session_id).name == "new-name"
