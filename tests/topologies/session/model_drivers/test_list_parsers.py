# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that Codex's models are read from the answer of `codex debug models`."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from topologies.session.model_drivers import cli_catalog, cli_versions

_FIXTURE = (
    Path(__file__).resolve().parents[3]
    / "fixtures"
    / "model_lists"
    / "codex-debug-models-2026-12-29.json"
)


def _codex_tree() -> cli_versions.VersionTree:
    tree = cli_versions.parse_codex_models(_FIXTURE.read_text(encoding="utf-8"))
    assert tree is not None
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


def test_codex_text_that_is_not_its_json_gives_none() -> None:
    assert cli_versions.parse_codex_models("not json") is None
    assert cli_versions.parse_codex_models('{"other": 1}') is None


def test_codex_is_listed_by_its_own_command(monkeypatch: pytest.MonkeyPatch) -> None:
    answer = _FIXTURE.read_text(encoding="utf-8")

    def run(command: tuple[str, ...], **_: object) -> subprocess.CompletedProcess[str]:
        assert command == ("codex", "debug", "models")
        return subprocess.CompletedProcess(command, 0, answer, "")

    monkeypatch.setattr(cli_versions.subprocess, "run", run)
    assert cli_catalog.CODEX.list_command == ("codex", "debug", "models")
    tree = cli_versions.CliVersions().probe("codex")
    assert tree.source == "live"
    assert tree.default_family == "gpt-6.3-astra"
