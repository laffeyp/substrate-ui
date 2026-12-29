# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a Claude session with no model picked runs the default the claude program names."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from topologies.session.model_drivers import cli_versions

_LISTED = (
    Path(__file__).resolve().parents[3]
    / "fixtures"
    / "model_lists"
    / "claude-initialize-2026-12-29.jsonl"
)


def test_claude_runs_the_default_its_program_names(monkeypatch: pytest.MonkeyPatch) -> None:
    answer = _LISTED.read_text(encoding="utf-8")

    def run(command: tuple[str, ...], **_: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(command, 0, answer, "")

    monkeypatch.setattr(cli_versions.subprocess, "run", run)
    versions = cli_versions.CliVersions()
    command = versions.command("claude")
    assert command is not None and command[-2:] == ["--model", "default"]
    picked = versions.command("claude", "claude-opus-5-5")
    assert picked is not None and picked[-2:] == ["--model", "claude-opus-5-5"]
