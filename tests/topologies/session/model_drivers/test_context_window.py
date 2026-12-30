# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks where the window of a command-line driver comes from, in order: the driver's live report,
its own settings, the window its model list gives the model, the user's `config.toml`, the default.
`SessionStarted` names the source."""

from __future__ import annotations

from pathlib import Path

import pytest

from substrate_language_models.command_line.responder import CommandLineResponder
from topologies.session.model_drivers.cli_versions import ListSource
from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.cli_versions import parse_codex_models
from topologies.session.model_drivers.context_window import ContextSource
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.context_window import model_from_command
from topologies.session.model_drivers.context_window import resolve_cli_context
from topologies.session.model_drivers.context_window import resolve_driver_context
from topologies.session.views.projections import TURN_HISTORY
from substrate import Event

_CODEX_LIST = (
    Path(__file__).resolve().parents[3]
    / "fixtures"
    / "model_lists"
    / "codex-debug-models-2026-12-29.json"
)
_NO_LIST = VersionTree(families=(), default_family=None, source=ListSource.UNREAD)


def _codex_list() -> VersionTree:
    return parse_codex_models(_CODEX_LIST.read_text(encoding="utf-8"))


def test_the_model_comes_from_the_command() -> None:
    assert model_from_command(["claude", "-p", "--model", "claude-opus-4-5"]) == "claude-opus-4-5"
    assert model_from_command(["codex", "exec", "-m", "gpt-5"]) == "gpt-5"
    assert model_from_command(["grok", "--model=grok-4.7"]) == "grok-4.7"
    assert model_from_command(["claude", "-p"]) is None


def test_a_codex_model_gets_the_window_its_list_reports(tmp_path: Path) -> None:
    command = ["codex", "exec", "-m", "gpt-6.3-astra"]

    window = resolve_cli_context(
        "codex",
        command,
        windows=_codex_list(),
        config_path=tmp_path / "none.toml",
        codex_home=tmp_path,
    )

    assert window == (872_000, ContextSource.LISTED)


def test_codex_with_no_model_named_gets_its_default_models_window(tmp_path: Path) -> None:
    window = resolve_cli_context(
        "codex",
        ["codex", "exec"],
        windows=_codex_list(),
        config_path=tmp_path / "none.toml",
        codex_home=tmp_path,
    )

    assert window == (872_000, ContextSource.LISTED)


def test_codexs_configured_model_is_looked_up_in_its_list(tmp_path: Path) -> None:
    (tmp_path / "config.toml").write_text('model = "gpt-6.3-astra"\n')

    window = resolve_cli_context(
        "codex",
        ["codex", "exec"],
        windows=_codex_list(),
        config_path=tmp_path / "none.toml",
        codex_home=tmp_path,
    )

    assert window == (872_000, ContextSource.LISTED)


def test_codexs_own_setting_comes_before_the_listed_window(tmp_path: Path) -> None:
    (tmp_path / "config.toml").write_text("model_context_window = 400000\n")
    command = ["codex", "exec", "-m", "gpt-6.3-astra"]

    window = resolve_cli_context(
        "codex",
        command,
        windows=_codex_list(),
        config_path=tmp_path / "none.toml",
        codex_home=tmp_path,
    )

    assert window == (400_000, ContextSource.CLI_SETTINGS)


def test_a_model_its_list_gives_no_window_has_no_typed_one(tmp_path: Path) -> None:
    command = ["claude", "--model", "claude-opus-5-5"]

    window = resolve_cli_context(
        "claude", command, windows=_NO_LIST, config_path=tmp_path / "none.toml"
    )

    assert window == (100_000, ContextSource.DEFAULT)


def test_an_unlisted_window_falls_to_the_config_then_the_default(tmp_path: Path) -> None:
    config = tmp_path / "config.toml"
    config.write_text("[driver.grok]\ncontext_tokens = 150000\n")
    command = ["grok", "-p", "-m", "grok-4.7"]

    configured = resolve_cli_context("grok", command, windows=_NO_LIST, config_path=config)
    defaulted = resolve_cli_context(
        "grok", command, windows=_NO_LIST, config_path=tmp_path / "x.toml"
    )

    assert configured == (150_000, ContextSource.CONFIG)
    assert defaulted == (100_000, ContextSource.DEFAULT)


def test_resolve_driver_context_reads_the_responders_model_in_the_drivers_list(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CODEX_HOME", str(tmp_path))
    responder = CommandLineResponder(["codex", "exec", "-m", "gpt-6.3-astra"], name="codex")
    asked: list[str] = []

    def list_models(name: str) -> VersionTree:
        asked.append(name)
        return _codex_list()

    window = resolve_driver_context(
        "codex",
        responder,
        list_models=list_models,
        config_path=tmp_path / "none.toml",
        cache=DriverContextCache(),
    )

    assert window == (872_000, ContextSource.LISTED)
    assert asked == ["codex"]


def test_a_reported_window_reaches_the_history_view() -> None:
    view = TURN_HISTORY.for_new_run()

    def ev(seq: int, kind: str, payload: dict[str, object]) -> Event:
        return Event(seq=seq, kind=kind, schema="", producer=None, t=0.0, payload=payload)

    view.update(ev(1, "UserMessage", {"text": "hi", "turn_index": 0}))
    assert view.value().window is None
    usage = {"model": "claude", "prompt_tokens": 9, "completion_tokens": 1, "wall_ms": 1}
    view.update(
        ev(
            2,
            "ModelReply",
            {"text": "ok", "usage": {**usage, "estimated": False, "context_window": 1_000_000}},
        )
    )
    assert view.value().window == 1_000_000
