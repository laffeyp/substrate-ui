# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that Codex's models are read from the answer of `codex debug models`, Grok Build's from
its `session/new` reply, Claude's from its `initialize` reply, and that a listing writes the
driver's input to the program."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import msgspec
import pytest

from topologies.session.exceptions import ModelListError
from topologies.session.model_drivers import cli_catalog, cli_versions
from topologies.session.model_drivers.driver import Driver

_FIXTURE = (
    Path(__file__).resolve().parents[3]
    / "fixtures"
    / "model_lists"
    / "codex-debug-models-2026-12-29.json"
)
_GROK_FIXTURE = _FIXTURE.with_name("grok-session-new-2026-12-29.json")
_CLAUDE_FIXTURE = _FIXTURE.with_name("claude-initialize-2026-12-29.jsonl")


def _codex_tree() -> cli_versions.VersionTree:
    tree = cli_versions.parse_codex_models(_FIXTURE.read_text(encoding="utf-8"))
    return tree


def test_codex_lists_its_listed_models_in_priority_order() -> None:
    tree = _codex_tree()
    ids = [family.id for family in tree.families]
    assert len(ids) == 9
    assert ids[0] == "gpt-6.3-astra"
    assert tree.default_family == "gpt-6.3-astra"
    first = tree.families[0]
    assert first.default_pin == "gpt-6.3-astra"
    assert first.pins[0].flag == ("-m", "gpt-6.3-astra")
    assert first.label == "GPT-6.3-Astra"


def test_codex_leaves_out_hidden_models() -> None:
    ids = {family.id for family in _codex_tree().families}
    assert "gpt-reserve" not in ids
    assert "codex-auto-review" not in ids


def test_codex_reasoning_levels_and_window_come_from_the_list() -> None:
    tree = _codex_tree()
    assert tree.reasoning["gpt-6.3-astra"][-1] == "persistent"
    assert tree.context_windows["gpt-6.3-astra"] == 872000


def test_codex_default_effort_is_the_list_default_reasoning_level() -> None:
    tree = _codex_tree()
    assert tree.default_reasoning["gpt-6.3-astra"] == "low"
    assert tree.default_reasoning["gpt-6.2-sol"] == "medium"


def test_codex_text_that_is_not_its_json_raises() -> None:
    with pytest.raises(ModelListError, match="did not decode"):
        cli_versions.parse_codex_models("not json")
    with pytest.raises(ModelListError, match="did not decode"):
        cli_versions.parse_codex_models('{"other": 1}')


def test_codex_is_listed_by_its_own_command(monkeypatch: pytest.MonkeyPatch) -> None:
    answer = _FIXTURE.read_text(encoding="utf-8")

    def run(command: tuple[str, ...], **_: object) -> subprocess.CompletedProcess[str]:
        assert command == ("codex", "debug", "models")
        return subprocess.CompletedProcess(command, 0, answer, "")

    monkeypatch.setattr(cli_versions.subprocess, "run", run)
    assert cli_catalog.CODEX.list_command == ("codex", "debug", "models")
    tree = cli_versions.CliVersions().probe("codex")
    assert tree.source is cli_versions.ListSource.LIVE
    assert tree.default_family == "gpt-6.3-astra"


def _grok_tree() -> cli_versions.VersionTree:
    tree = cli_versions.parse_grok_models(_GROK_FIXTURE.read_text(encoding="utf-8"))
    return tree


def test_grok_lists_the_reply_models_in_its_order() -> None:
    reply = msgspec.json.decode(_GROK_FIXTURE.read_bytes())["result"]["models"]
    tree = _grok_tree()
    assert [family.id for family in tree.families] == [
        model["modelId"] for model in reply["availableModels"]
    ]
    assert len(tree.families) == 60
    grok = next(family for family in tree.families if family.id == "grok-4.7")
    assert grok.label == "Grok 4.7"
    assert grok.default_pin == "grok-4.7"
    assert grok.pins[0].flag == ("-m", "grok-4.7")


def test_grok_default_is_the_reply_current_model() -> None:
    assert _grok_tree().default_family == "grok-4.7"


def test_grok_window_and_efforts_come_from_the_reply() -> None:
    tree = _grok_tree()
    assert tree.context_windows["grok-4.7"] == 500000
    assert tree.reasoning["grok-4.7"] == ("low", "medium", "high", "xhigh")


def test_grok_default_effort_is_the_one_the_reply_marks() -> None:
    tree = _grok_tree()
    assert tree.default_reasoning["grok-4.7"] == "high"
    assert "default" not in tree.default_reasoning


def test_grok_output_without_a_session_new_result_raises() -> None:
    initialize = '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1}}\nnot json\n'
    with pytest.raises(ModelListError, match="session/new"):
        cli_versions.parse_grok_models(initialize)
    with pytest.raises(ModelListError, match="session/new"):
        cli_versions.parse_grok_models("")


def test_listed_tree_writes_the_list_input_and_reads_the_answer(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    echo = "import sys; sys.stdout.write(sys.stdin.read())"
    driver = Driver(
        name="grok",
        list_command=(sys.executable, "-c", echo),
        list_input=_GROK_FIXTURE.read_bytes(),
    )
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, "grok", driver)
    tree = cli_versions.CliVersions().probe("grok")
    assert tree.source is cli_versions.ListSource.LIVE
    assert tree.default_family == "grok-4.7"
    assert len(tree.families) == 60


def test_a_list_that_does_not_decode_keeps_the_decode_error_as_its_reason(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    driver = Driver(
        name="codex",
        list_command=(sys.executable, "-c", "print('not json')"),
    )
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, "codex", driver)
    with pytest.raises(msgspec.DecodeError) as decode:
        msgspec.json.decode("not json\n")

    tree = cli_versions.CliVersions().probe("codex")

    assert tree.families == ()
    assert tree.unread is not None
    assert str(decode.value) in tree.unread


def _claude_tree() -> cli_versions.VersionTree:
    tree = cli_versions.parse_claude_models(_CLAUDE_FIXTURE.read_text(encoding="utf-8"))
    return tree


def test_claude_lists_the_reply_models_in_its_order_default_first() -> None:
    reply = msgspec.json.decode(_CLAUDE_FIXTURE.read_bytes())["response"]["response"]["models"]
    tree = _claude_tree()
    assert [family.id for family in tree.families] == [model["value"] for model in reply]
    assert len(tree.families) == 15
    assert tree.families[0].id == "default"
    assert tree.default_family == "default"


def test_claude_model_without_levels_has_none() -> None:
    assert _claude_tree().reasoning["claude-haiku-4-5-20251001"] == ()


def test_claude_pin_runs_the_model_by_its_value() -> None:
    opus = next(family for family in _claude_tree().families if family.id == "claude-opus-4-8")
    assert opus.label == "Opus 4.8"
    assert opus.default_pin == "claude-opus-4-8"
    assert opus.pins[0].flag == ("--model", "claude-opus-4-8")


def test_claude_text_without_a_control_response_raises() -> None:
    with pytest.raises(ModelListError, match="initialize"):
        cli_versions.parse_claude_models('{"type":"system"}\nnot json\n')
    with pytest.raises(ModelListError, match="initialize"):
        cli_versions.parse_claude_models("")


def test_claude_is_listed_by_its_initialize_request() -> None:
    assert cli_catalog.CLAUDE.list_command[:2] == ("claude", "-p")
    assert b'"subtype":"initialize"' in cli_catalog.CLAUDE.list_input


def test_an_unread_list_is_read_again_at_the_next_probe(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fails_once = (
        "import pathlib, sys\n"
        "marker = pathlib.Path(sys.argv[1])\n"
        "if not marker.exists():\n"
        "    marker.touch()\n"
        "    sys.exit(3)\n"
        "sys.stdout.write(pathlib.Path(sys.argv[2]).read_text(encoding='utf-8'))\n"
    )
    command = (sys.executable, "-c", fails_once, str(tmp_path / "failed"), str(_FIXTURE))
    monkeypatch.setitem(
        cli_catalog.KNOWN_CLI_ADAPTERS, "codex", Driver(name="codex", list_command=command)
    )
    versions = cli_versions.CliVersions()

    first = versions.probe("codex")
    second = versions.probe("codex")

    assert first.source is cli_versions.ListSource.UNREAD
    assert second.source is cli_versions.ListSource.LIVE
