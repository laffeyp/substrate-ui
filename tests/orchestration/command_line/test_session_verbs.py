# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session` verb's subverbs (ls, end, rm, set-name), each run against a daemon served in this
process: the daemon receives the HTTP request and its registry state carries the assertion."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from click.testing import CliRunner

from command_line import daemon_client
from command_line.__main__ import main
from command_line.console import EXIT_CONFIG
from served_daemon import served_daemon


@pytest.fixture(scope="module")
def daemon_app(tmp_path_factory: pytest.TempPathFactory) -> Iterator[tuple[Any, str]]:
    with served_daemon(tmp_path_factory.mktemp("cli-session-222")) as served:
        yield served


@pytest.fixture(scope="module")
def daemon_base(daemon_app: tuple[Any, str]) -> str:
    return daemon_app[1]


def _create(name: str | None = None) -> str:
    session = daemon_client.create_session(driver="deterministic", name=name)
    return session["session_id"]


def test_session_ls_shows_a_created_session(daemon_base: str) -> None:
    sid = _create("ls-target")
    result = CliRunner().invoke(main, ["session", "ls"])
    assert result.exit_code == 0, result.output
    assert sid in result.output
    assert "ls-target" in result.output


def test_session_end_by_name(daemon_base: str, daemon_app: tuple[Any, str]) -> None:
    from topologies.session.session_management.session_catalog.manifest import SessionStatus

    sid = _create("end-me")
    result = CliRunner().invoke(main, ["session", "end", "end-me"])
    assert result.exit_code == 0, result.output
    assert daemon_app[0].sessions.catalog.get(sid).status == SessionStatus.ENDED


def test_session_end_unknown_name_exits_config(daemon_base: str) -> None:
    result = CliRunner().invoke(main, ["session", "end", "no-such-name"])
    assert result.exit_code == EXIT_CONFIG
    assert "no session named" in result.output


def test_session_rm_recent_without_force_refuses(daemon_base: str) -> None:
    _create("rm-recent")
    result = CliRunner().invoke(main, ["session", "rm", "rm-recent"])
    assert result.exit_code == EXIT_CONFIG
    assert "--force" in result.output


def test_session_rm_with_force_deletes(daemon_base: str, daemon_app: tuple[Any, str]) -> None:
    sid = _create("rm-forced")
    assert daemon_app[0].sessions.catalog.get(sid) is not None
    result = CliRunner().invoke(main, ["session", "rm", "rm-forced", "--force"])
    assert result.exit_code == 0, result.output
    assert daemon_app[0].sessions.catalog.get(sid) is None


def test_session_set_name_renames(daemon_base: str, daemon_app: tuple[Any, str]) -> None:
    sid = _create("old-name")
    result = CliRunner().invoke(main, ["session", "set-name", sid, "new-name"])
    assert result.exit_code == 0, result.output
    assert daemon_app[0].sessions.catalog.get(sid).name == "new-name"
