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
from topologies.session.prompt_assembly.guidance_bundles.bundles import load_bundle


def test_wizard_writes_valid_bundle_that_loads_back(bundles_root: Path) -> None:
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
    bundle = load_bundle("wizard-test", bundles_root=bundles_root)
    assert bundle.name == "wizard-test"
    assert bundle.methodology == "review the diff carefully"
    assert bundle.style == "blunt"
    assert "unsafe pattern" in bundle.per_turn.lower()


def test_wizard_falls_back_to_public_example_template(bundles_root: Path) -> None:
    result = CliRunner().invoke(
        main,
        ["bundle", "create", "review-wizard", "--wizard=code_review"],
        input="Review the diff\nblunt\ny\ny\n",
    )
    assert result.exit_code == 0, result.output
    bundle = load_bundle("review-wizard", bundles_root=bundles_root)
    assert bundle.name == "review-wizard"
    assert bundle.extends == ("code_review",)
    assert bundle.methodology.startswith("Review the diff\n\nCite the file and the line")
    assert bundle.style == "blunt"
    assert bundle.per_turn == "Flag any unsafe pattern before you leave the file."


def test_wizard_bare_no_flag_still_scaffolds_empty(bundles_root: Path) -> None:
    result = CliRunner().invoke(main, ["bundle", "create", "empty-bundle"])
    assert result.exit_code == 0, result.output
    bundle = load_bundle("empty-bundle", bundles_root=bundles_root)
    assert bundle.methodology == ""
    assert bundle.style == ""
    assert bundle.per_turn == ""


def test_wizard_unknown_template_exits_config(bundles_root: Path) -> None:
    result = CliRunner().invoke(main, ["bundle", "create", "x", "--wizard=no-such-template"])
    assert result.exit_code == EXIT_CONFIG
    assert "template" in result.output.lower()


@pytest.mark.parametrize(
    "template_name,piped_answers",
    [
        ("code_review", ["the rubric text", "blunt", "y", "y"]),
        ("pair_coding", ["every-edit", "one-line note", "y"]),
        ("best_of_n_verified", ["strict", "add a comment about the bug", "y"]),
        ("research_sweep", ["read", "one-page", "y"]),
        ("writing", ["plain", "the reader", "y", "keep it under 400 words"]),
    ],
)
def test_wizard_writes_valid_bundle_for_each_template(
    template_name: str,
    piped_answers: list[str],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    bundle_name = f"{template_name}-wizard-test"
    piped = "\n".join(piped_answers)
    result = CliRunner().invoke(
        main,
        ["bundle", "create", bundle_name, f"--wizard={template_name}"],
        input=piped,
    )
    assert result.exit_code == 0, result.output
    bundle = load_bundle(bundle_name, bundles_root=tmp_path / "bundles")
    assert bundle.name == bundle_name
