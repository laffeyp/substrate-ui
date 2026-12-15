# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The chat loop's slash router. The state-changing slashes (`/model`, `/tools`, `/list`) run
against a daemon served in this process, so each test checks both the request the command line sent
and the state the daemon holds afterward. The slashes that never reach the daemon are checked
alone."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest

from command_line import daemon_client
from served_daemon import served_daemon


@pytest.fixture(scope="module")
def daemon_app(tmp_path_factory: pytest.TempPathFactory) -> Iterator[tuple[Any, str]]:
    with served_daemon(tmp_path_factory.mktemp("daemon-base")) as served:
        yield served


@pytest.fixture(scope="module")
def daemon_base(daemon_app: tuple[Any, str]) -> str:
    return daemon_app[1]


@pytest.fixture
def session(daemon_base: str) -> dict[str, Any]:
    created = daemon_client.create_session(driver="deterministic")
    return created


@pytest.fixture(autouse=True)
def _capture_err(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    from command_line.console import console

    lines: list[str] = []
    monkeypatch.setattr(console, "print", lambda msg, **_kw: lines.append(str(msg)))
    return lines


def _route(
    line: str, session: dict[str, Any], pending: dict[str, Any] | None = None
) -> tuple[bool, dict[str, Any]]:
    from command_line import chat

    p = pending if pending is not None else {}
    handled = chat.slash_route(line, session, p)
    return handled, p


def test_help_prints_slash_list_and_returns_true(
    session: dict[str, Any], _capture_err: list[str]
) -> None:
    from command_line.chat import SlashCommand

    handled, _ = _route("/help", session)
    assert handled is True
    body = "\n".join(_capture_err)
    for cmd in SlashCommand:
        assert cmd.value in body, f"/help output missing {cmd.value}"


def test_exit_returns_false_so_repl_sends_as_user_message(session: dict[str, Any]) -> None:
    handled, _ = _route("/exit", session)
    assert handled is False


def test_slash_command_exit_matches_session_end_on_exit_sentinel() -> None:
    from command_line.chat import SlashCommand
    from topologies.session.session_vocabulary.kinds import END_ON_EXIT_SENTINEL

    assert SlashCommand.EXIT.value == END_ON_EXIT_SENTINEL, (
        f"SlashCommand.EXIT ({SlashCommand.EXIT.value!r}) diverged from "
        f"END_ON_EXIT_SENTINEL ({END_ON_EXIT_SENTINEL!r}). Rename one side; "
        "a rename on both, matching, silences this test."
    )


def test_non_slash_returns_false(session: dict[str, Any]) -> None:
    handled, _ = _route("hello there", session)
    assert handled is False


def test_context_stores_pending_range_and_kinds(session: dict[str, Any]) -> None:
    handled, pending = _route("/context 3-9 --kind ToolResult", session)
    assert handled is True
    assert pending == {"parent_seq_range": [3, 9], "kinds": ["ToolResult"]}


def test_unknown_slash_returns_true_with_hint(
    session: dict[str, Any], _capture_err: list[str]
) -> None:
    handled, _ = _route("/nonsense", session)
    assert handled is True
    body = "\n".join(_capture_err)
    assert "unknown slash" in body
    assert "/help" in body


def test_model_missing_arg_prints_error(session: dict[str, Any], _capture_err: list[str]) -> None:
    handled, _ = _route("/model", session)
    assert handled is True
    body = "\n".join(_capture_err)
    assert "exactly one" in body


def test_run_prints_hint_and_does_not_pollute_pending_context(
    session: dict[str, Any], _capture_err: list[str]
) -> None:
    handled, pending = _route("/run coding_flow", session)
    assert handled is True
    assert pending == {}, (
        f"/run leaked into pending_context: {pending!r}; a next turn would 400 on it"
    )
    body = "\n".join(_capture_err)
    assert "/run" in body and "not yet shipped" in body


def test_list_applications_prints_hint_and_does_not_pollute_pending_context(
    session: dict[str, Any], _capture_err: list[str]
) -> None:
    handled, pending = _route("/list applications", session)
    assert handled is True
    assert pending == {}, (
        f"/list applications leaked into pending_context: {pending!r}; a next turn would 400 on it"
    )
    body = "\n".join(_capture_err)
    assert "/list applications" in body and "not yet shipped" in body


def test_model_slash_updates_manifest_driver_on_the_daemon(
    session: dict[str, Any], daemon_base: str, daemon_app: tuple[Any, str]
) -> None:
    sid = session["session_id"]
    handled, _ = _route("/model deterministic", session)
    assert handled is True
    manifest = daemon_app[0].sessions.catalog.get(sid)
    assert manifest.driver == "deterministic"


def test_tools_slash_updates_manifest_tools_on_the_daemon(
    session: dict[str, Any], daemon_base: str, daemon_app: tuple[Any, str]
) -> None:
    sid = session["session_id"]
    handled, _ = _route("/tools read_file,grep", session)
    assert handled is True
    manifest = daemon_app[0].sessions.catalog.get(sid)
    assert manifest.tools == ("read_file", "grep")


def test_list_sessions_slash_hits_real_daemon_and_shows_this_session(
    session: dict[str, Any], daemon_base: str, _capture_err: list[str]
) -> None:
    handled, _ = _route("/list sessions", session)
    assert handled is True
    body = "\n".join(_capture_err)
    assert session["session_id"] in body, (
        f"real daemon returned no session_id in /list sessions output: {body!r}"
    )


def test_list_rejects_unknown_target_by_name(
    session: dict[str, Any], _capture_err: list[str]
) -> None:
    handled, pending = _route("/list bogus", session)
    assert handled is True
    assert pending == {}, "the invalid-target path must not set a deferred marker"
    body = "\n".join(_capture_err)
    assert "bogus" in body, f"error must name the offending value: {body!r}"
    for valid in ("sessions", "topologies", "records", "applications"):
        assert valid in body, f"error must list valid target {valid!r}: {body!r}"
