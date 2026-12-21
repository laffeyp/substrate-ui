# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The chat loop's slash router. The state-changing slashes (`/model`, `/tools`, `/list`) run
against a daemon served in this process, so each test checks both the request the command line sent
and the state the daemon holds afterward. The slashes that never reach the daemon are checked
alone."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
import server

from command_line import daemon_client
from command_line.chat import ListTarget, SlashCommand, SlashRouter
from command_line.console import console
from served_daemon import served_daemon
from topologies.session.session_vocabulary.kinds import END_ON_EXIT_SENTINEL


@pytest.fixture(scope="module")
def daemon(tmp_path_factory: pytest.TempPathFactory) -> Iterator[server.App]:
    with served_daemon(tmp_path_factory.mktemp("daemon-base")) as (app, _base):
        yield app


@pytest.fixture
def session_id(daemon: server.App) -> str:
    return str(daemon_client.create_session(driver="deterministic")["session_id"])


@pytest.fixture
def router() -> SlashRouter:
    return SlashRouter("s_not_asked")


@pytest.fixture(autouse=True)
def printed(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    lines: list[str] = []
    monkeypatch.setattr(console, "print", lambda line: lines.append(str(line)))
    return lines


def test_help_names_every_command(router: SlashRouter, printed: list[str]) -> None:
    assert router.route("/help") is True

    assert [command for command in SlashCommand if command.value not in printed[0]] == []


@pytest.mark.parametrize("line", ["/exit", "hello there", ""])
def test_a_message_is_left_to_the_session(router: SlashRouter, line: str) -> None:
    assert router.route(line) is False


def test_the_word_that_ends_a_chat_is_the_one_that_ends_a_session() -> None:
    assert SlashCommand.EXIT.value == END_ON_EXIT_SENTINEL


def test_a_context_goes_with_the_next_message_once(router: SlashRouter) -> None:
    assert router.route("/context 3-9 --kind ToolResult") is True

    assert router.take_context() == {"parent_seq_range": [3, 9], "kinds": ["ToolResult"]}
    assert router.take_context() is None


@pytest.mark.parametrize(
    ("line", "said"),
    [
        ("/context", "[repl] /context <lo-hi> [--kind K]"),
        ("/context 39", "[repl] /context range parse failed: range must be <lo>-<hi>"),
        ("/inspect", "[repl] /inspect <record-path>"),
        ("/model", "[repl] /model requires exactly one driver name"),
        ("/nonsense", "[repl] unknown slash: /nonsense. Try /help."),
        ("/replay", "[repl] /replay <record-path>"),
    ],
)
def test_a_command_given_wrongly_says_how_it_is_given(
    router: SlashRouter, printed: list[str], line: str, said: str
) -> None:
    assert router.route(line) is True

    assert printed == [said]
    assert router.take_context() is None


@pytest.mark.parametrize("line", ["/run coding_flow", "/list applications"])
def test_a_command_that_is_not_shipped_says_so_and_leaves_no_context(
    router: SlashRouter, printed: list[str], line: str
) -> None:
    assert router.route(line) is True

    assert line.split()[0] in printed[0] and "not yet shipped" in printed[0]
    assert router.take_context() is None


def test_an_unknown_list_is_named_beside_the_valid_ones(
    router: SlashRouter, printed: list[str]
) -> None:
    assert router.route("/list bogus") is True

    assert "bogus" in printed[0]
    assert [target for target in ListTarget if target.value not in printed[0]] == []


def test_a_record_that_cannot_be_read_is_reported(router: SlashRouter, printed: list[str]) -> None:
    router.route("/inspect /nonexistent/record")
    assert printed == []
    router.route("/replay /nonexistent/record")
    assert printed[0].startswith("[repl] /replay failed: ")


def test_model_changes_the_sessions_driver(daemon: server.App, session_id: str) -> None:
    assert SlashRouter(session_id).route("/model claude") is True

    assert daemon.sessions.catalog.get(session_id).driver == "claude"


def test_tools_changes_the_sessions_tools(daemon: server.App, session_id: str) -> None:
    assert SlashRouter(session_id).route("/tools read_file,grep") is True

    assert daemon.sessions.catalog.get(session_id).tools == ("read_file", "grep")


def test_list_shows_the_sessions_of_the_daemon(session_id: str, printed: list[str]) -> None:
    assert SlashRouter(session_id).route("/list sessions") is True

    assert any(session_id in line for line in printed)
