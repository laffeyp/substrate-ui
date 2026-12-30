# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the context window a session reads from each provider when it opens, the smaller one a
user may set, the most tokens a reply may take, and the reason given when no window can be read."""

from __future__ import annotations

import os
import shlex
from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
import server
from support.session_build import session_config

from substrate import Event
from substrate_language_models.command_line.responder import CommandLineResponder
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.exceptions import ContextWindowError
from topologies.session.model_drivers.cli_catalog import CLAUDE
from topologies.session.model_drivers.cli_versions import ListSource
from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.cli_versions import parse_codex_models
from topologies.session.model_drivers.cli_versions import parse_grok_models
from topologies.session.model_drivers.context_window import ContextSource
from topologies.session.model_drivers.context_window import model_from_command
from topologies.session.model_drivers.context_window import read_context_window
from topologies.session.model_drivers.driver import ModelFamily
from topologies.session.model_drivers.driver import ModelPin
from topologies.session.triggers.inputs import history_ticket
from topologies.session.triggers.inputs import session_facts
from topologies.session.views.projections import TURN_HISTORY

_FIXTURES = Path(__file__).resolve().parents[3] / "fixtures" / "model_lists"
_OPUS = "claude-opus-5-6"
_HAIKU = "claude-haiku-4-5"

type StandIn = Callable[[str, str], Path]


def _claude_list(name: str) -> VersionTree:
    families = tuple(
        ModelFamily(model, model, model, (ModelPin(model, model, ("--model", model)),))
        for model in (_OPUS, _HAIKU)
    )
    return VersionTree(families=families, default_family=_OPUS, source=ListSource.LIVE)


def _codex_list(name: str) -> VersionTree:
    text = (_FIXTURES / "codex-debug-models-2026-12-29.json").read_text(encoding="utf-8")
    return parse_codex_models(text)


def _grok_list(name: str) -> VersionTree:
    text = (_FIXTURES / "grok-session-new-2026-12-29.json").read_text(encoding="utf-8")
    return parse_grok_models(text)


def _claude_session(model: str) -> CommandLineResponder:
    command = [*CLAUDE.command, *CLAUDE.isolation_flags, "--model", model]
    return CommandLineResponder(command, name="claude")


@pytest.fixture
def stand_in(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> StandIn:
    folder = tmp_path / "programs"
    folder.mkdir()
    monkeypatch.setenv("PATH", str(folder), prepend=os.pathsep)

    def write(name: str, body: str) -> Path:
        program = folder / name
        program.write_text(f"#!/bin/sh\n{body}\n", encoding="utf-8")
        program.chmod(0o755)
        return folder

    return write


def _claude_prints(stand_in: StandIn, fixture: str) -> Path:
    folder = stand_in("claude", "exit 0")
    return stand_in(
        "claude",
        f"printf '%s\\n' \"$@\" > {shlex.quote(str(folder / 'arguments'))}\n"
        f"cat > {shlex.quote(str(folder / 'asked'))}\n"
        f"cat {shlex.quote(str(_FIXTURES / fixture))}",
    )


def _fake_ollama(monkeypatch: pytest.MonkeyPatch, model_info: dict[str, Any] | None) -> None:
    class _HTTPError(Exception):
        pass

    def post(url: str, json: dict[str, Any], timeout: float) -> SimpleNamespace:
        if model_info is None:
            raise _HTTPError("connection refused")
        return SimpleNamespace(
            raise_for_status=lambda: None, json=lambda: {"model_info": model_info}
        )

    fake = SimpleNamespace(
        post=post, Timeout=lambda read, connect: (read, connect), HTTPError=_HTTPError
    )
    monkeypatch.setitem(__import__("sys").modules, "httpx", fake)


def test_the_model_comes_from_the_command() -> None:
    assert model_from_command(["claude", "-p", "--model", "claude-opus-4-5"]) == "claude-opus-4-5"
    assert model_from_command(["codex", "exec", "-m", "gpt-5"]) == "gpt-5"
    assert model_from_command(["grok", "--model=grok-4.7"]) == "grok-4.7"
    assert model_from_command(["claude", "-p"]) is None


def test_a_claude_session_reads_the_window_claude_prints_for_context(
    stand_in: StandIn, tmp_path: Path
) -> None:
    folder = _claude_prints(stand_in, "claude-context-opus-5-6-2026-12-29.txt")

    window = read_context_window(
        "claude",
        _claude_session(_OPUS),
        list_models=_claude_list,
        config_path=tmp_path / "none.toml",
    )

    assert window.context_window == 1_000_000
    assert window.context_window_source is ContextSource.REPORTED
    assert window.max_output_tokens == 128_000
    assert (folder / "asked").read_text(encoding="utf-8") == "/context"
    arguments = (folder / "arguments").read_text(encoding="utf-8").split("\n")[:-1]
    assert arguments == ["-p", *CLAUDE.isolation_flags, "--model", _OPUS]


def test_a_window_printed_in_thousands_is_read(stand_in: StandIn, tmp_path: Path) -> None:
    _claude_prints(stand_in, "claude-context-haiku-4-5-2026-12-29.txt")

    window = read_context_window(
        "claude",
        _claude_session(_HAIKU),
        list_models=_claude_list,
        config_path=tmp_path / "none.toml",
    )

    assert window.context_window == 200_000


@pytest.mark.parametrize("model_flags", [["-m", "gpt-6.3-astra"], []])
def test_a_codex_session_reads_the_window_its_list_gives(
    model_flags: list[str], tmp_path: Path
) -> None:
    responder = CommandLineResponder(["codex", "exec", *model_flags], name="codex")

    window = read_context_window(
        "codex", responder, list_models=_codex_list, config_path=tmp_path / "none.toml"
    )

    assert window.context_window == 872_000
    assert window.context_window_source is ContextSource.LISTED


def test_a_grok_session_reads_the_window_its_list_gives(tmp_path: Path) -> None:
    responder = CommandLineResponder(["grok", "-p", "-m", "grok-4.7"], name="grok")

    window = read_context_window(
        "grok", responder, list_models=_grok_list, config_path=tmp_path / "none.toml"
    )

    assert window.context_window == 500_000
    assert window.context_window_source is ContextSource.LISTED


def test_an_ollama_session_reads_the_window_api_show_reports(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _fake_ollama(monkeypatch, {"llama.context_length": 8192})

    window = read_context_window(
        "llama3.2:1b",
        OllamaResponder("llama3.2:1b"),
        list_models=_claude_list,
        config_path=tmp_path / "none.toml",
    )

    assert window.context_window == 8192
    assert window.context_window_source is ContextSource.REPORTED
    assert window.max_output_tokens == 4096


def test_the_deterministic_stand_in_keeps_its_own_window(tmp_path: Path) -> None:
    window = read_context_window(
        "deterministic",
        DeterministicResponder(seed=0),
        list_models=_claude_list,
        config_path=tmp_path / "none.toml",
    )

    assert window.context_window == 4096
    assert window.context_window_source is ContextSource.FIXED


def test_a_smaller_user_setting_wins(stand_in: StandIn, tmp_path: Path) -> None:
    _claude_prints(stand_in, "claude-context-opus-5-6-2026-12-29.txt")
    config = tmp_path / "config.toml"
    config.write_text("[driver.claude]\ncontext_tokens = 200000\n", encoding="utf-8")

    window = read_context_window(
        "claude", _claude_session(_OPUS), list_models=_claude_list, config_path=config
    )

    assert window.context_window == 200_000
    assert window.context_window_source is ContextSource.USER_SETTING
    assert window.max_output_tokens == 100_000


@pytest.mark.parametrize(
    "written",
    [
        "[driver.claude]\ncontext_tokens = 2000000\n",
        "[driver.claude]\ncontext_tokens = 0\n",
        "[driver.codex]\ncontext_tokens = 128000\n",
        "this is not valid toml [[[\n",
    ],
)
def test_the_providers_window_stands_against_any_other_setting(
    written: str, stand_in: StandIn, tmp_path: Path
) -> None:
    _claude_prints(stand_in, "claude-context-opus-5-6-2026-12-29.txt")
    config = tmp_path / "config.toml"
    config.write_text(written, encoding="utf-8")

    window = read_context_window(
        "claude", _claude_session(_OPUS), list_models=_claude_list, config_path=config
    )

    assert window.context_window == 1_000_000
    assert window.context_window_source is ContextSource.REPORTED


@pytest.mark.parametrize(
    ("body", "reason"),
    [
        ("echo 'Not logged in' >&2\nexit 1", "exited 1: Not logged in"),
        ("echo 'no usage here'", "printed no context window"),
    ],
)
def test_a_window_claude_does_not_give_is_an_error_naming_the_command(
    body: str, reason: str, stand_in: StandIn, tmp_path: Path
) -> None:
    stand_in("claude", body)

    with pytest.raises(ContextWindowError, match=reason) as raised:
        read_context_window(
            "claude",
            _claude_session(_OPUS),
            list_models=_claude_list,
            config_path=tmp_path / "none.toml",
        )

    assert "claude -p" in str(raised.value)


def test_an_unread_list_is_the_reason_a_window_is_unknown(tmp_path: Path) -> None:
    def unread(name: str) -> VersionTree:
        return VersionTree(
            families=(),
            default_family=None,
            source=ListSource.UNREAD,
            unread="codex debug models exited 1: Not logged in",
        )

    with pytest.raises(ContextWindowError, match="codex debug models exited 1: Not logged in"):
        read_context_window(
            "codex",
            CommandLineResponder(["codex", "exec"], name="codex"),
            list_models=unread,
            config_path=tmp_path / "none.toml",
        )


def test_an_ollama_that_does_not_answer_is_the_reason_a_window_is_unknown(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    _fake_ollama(monkeypatch, None)

    with pytest.raises(ContextWindowError, match="/api/show.*connection refused"):
        read_context_window(
            "dead:1b",
            OllamaResponder("dead:1b"),
            list_models=_claude_list,
            config_path=tmp_path / "none.toml",
        )


def test_a_session_whose_window_cannot_be_read_does_not_open(
    stand_in: StandIn, app: server.App, tmp_path: Path
) -> None:
    stand_in("claude", "echo 'Not logged in' >&2\nexit 1")
    manifest = app.sessions.catalog.create(
        session_id="s_no_window",
        name=None,
        driver="claude",
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    hello = UserMessage(text="hello", turn_index=0, assembled_prompt="", slash_source=None)

    with pytest.raises(ContextWindowError, match="Not logged in"):
        app.sessions.dispatcher.turn_sync("s_no_window", hello)

    assert not list(Path(manifest.record_root).glob("events-*"))


def test_two_turns_of_a_session_ask_claude_for_its_window_once(
    stand_in: StandIn, app: server.App, tmp_path: Path
) -> None:
    asked = tmp_path / "context-asked"
    answer = _FIXTURES / "claude-context-opus-5-6-2026-12-29.txt"
    stand_in(
        "claude",
        'if [ "$(cat)" = /context ]; then\n'
        f"echo asked >> {shlex.quote(str(asked))}\n"
        f"cat {shlex.quote(str(answer))}\n"
        "else\n"
        """echo '{"type":"result","result":"ok","usage":{}}'\n"""
        "fi",
    )
    app.sessions.catalog.create(
        session_id="s_two_turns",
        name=None,
        driver="claude",
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )

    for turn_index in (0, 1):
        hello = UserMessage(
            text="hello", turn_index=turn_index, assembled_prompt="", slash_source=None
        )
        app.sessions.dispatcher.turn_sync("s_two_turns", hello)

    assert asked.read_text(encoding="utf-8").splitlines() == ["asked"]


def test_a_window_a_reply_reports_does_not_move_the_cut(tmp_path: Path) -> None:
    config = session_config(
        driver=DeterministicResponder(seed=0),
        context_window=4096,
        max_output_tokens=2048,
        tools={},
        session_id="s_reported",
        workspace_path=str(tmp_path),
    )
    usage = {"estimated": False, "prompt_tokens": 9, "context_window": 1_000_000}
    view = TURN_HISTORY.for_new_run()
    for seq, kind, payload in (
        (1, "UserMessage", {"text": "word " * 100, "turn_index": 0}),
        (2, "ModelReply", {"text": "ok", "usage": usage}),
        (3, "UserMessage", {"text": "word " * 3000, "turn_index": 1}),
    ):
        view.update(Event(seq=seq, kind=kind, schema="", producer=None, t=0.0, payload=payload))
    ticket = history_ticket(session_facts(config), view.value(), [], [], 3)
    assert ticket.dropped == (1, 2)
