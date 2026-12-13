# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`bundle create --wizard`, run with piped answers and loaded back through `load_bundle` to show
the rendered files make a valid bundle."""

from __future__ import annotations

from pathlib import Path

import pytest
from click.testing import CliRunner

from command_line.__main__ import main
from command_line.console import EXIT_CONFIG


@pytest.fixture
def wizard_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr("command_line.bundle._bundles_root_cli", lambda: tmp_path)
    return tmp_path


def test_wizard_writes_valid_bundle_that_loads_back(wizard_env: Path) -> None:
    from orchestration.bundles.bundles import load_bundle

    runner = CliRunner()
    piped = "\n".join(
        [
            "reviewer",
            "review the diff carefully",
            "blunt",
            "",
            "y",
        ]
    )
    result = runner.invoke(main, ["bundle", "create", "wizard-test", "--wizard"], input=piped)
    assert result.exit_code == 0, result.output
    bundle = load_bundle("wizard-test", bundles_root=wizard_env)
    assert bundle.name == "wizard-test"
    assert bundle.methodology == "review the diff carefully"
    assert bundle.style == "blunt"
    assert "unsafe pattern" in bundle.per_turn.lower()


def test_wizard_bare_no_flag_still_scaffolds_empty(wizard_env: Path) -> None:
    from orchestration.bundles.bundles import load_bundle

    result = CliRunner().invoke(main, ["bundle", "create", "empty-bundle"])
    assert result.exit_code == 0, result.output
    bundle = load_bundle("empty-bundle", bundles_root=wizard_env)
    assert bundle.methodology == ""
    assert bundle.style == ""
    assert bundle.per_turn == ""


def test_wizard_unknown_template_exits_config(wizard_env: Path) -> None:
    result = CliRunner().invoke(main, ["bundle", "create", "x", "--wizard=no-such-template"])
    assert result.exit_code == EXIT_CONFIG
    assert "template" in result.output.lower()
