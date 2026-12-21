# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `bundle` verb's subverbs (create, ls, show, edit): filesystem operations, checked against a
temporary bundles folder, with no daemon."""

from __future__ import annotations

from pathlib import Path

import pytest
from click.testing import CliRunner

from command_line.__main__ import main
from command_line.console import EXIT_CONFIG


@pytest.fixture
def bundles_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    root = tmp_path / "bundles"
    root.mkdir()
    return root


def test_bundle_create_scaffolds_directory(bundles_root: Path) -> None:
    result = CliRunner().invoke(main, ["bundle", "create", "team-review"])
    assert result.exit_code == 0, result.output
    target = bundles_root / "team-review"
    assert (target / "bundle.toml").is_file()
    for slot in ("methodology.md", "style.md", "per-turn.md"):
        assert (target / slot).is_file()
    assert (target / "corpus").is_dir()
    toml_text = (target / "bundle.toml").read_text(encoding="utf-8")
    assert 'name = "team-review"' in toml_text


def test_bundle_create_on_existing_refuses(bundles_root: Path) -> None:
    (bundles_root / "already").mkdir()
    result = CliRunner().invoke(main, ["bundle", "create", "already"])
    assert result.exit_code == EXIT_CONFIG
    assert "already exists" in result.output


def test_bundle_ls_lists_directories_only(bundles_root: Path) -> None:
    (bundles_root / "a-bundle").mkdir()
    (bundles_root / "b-bundle").mkdir()
    (bundles_root / "stray-file.txt").write_text("ignored", encoding="utf-8")
    result = CliRunner().invoke(main, ["bundle", "ls"])
    assert result.exit_code == 0, result.output
    names = result.output.strip().splitlines()
    assert "a-bundle" in names
    assert "b-bundle" in names
    assert "stray-file.txt" not in names


def test_bundle_show_prints_slot_contents(bundles_root: Path) -> None:
    CliRunner().invoke(main, ["bundle", "create", "showable"])
    (bundles_root / "showable" / "methodology.md").write_text(
        "the-methodology-marker", encoding="utf-8"
    )
    result = CliRunner().invoke(main, ["bundle", "show", "showable"])
    assert result.exit_code == 0, result.output
    assert 'name = "showable"' in result.output
    assert "the-methodology-marker" in result.output


def test_bundle_show_missing_bundle_exits_config(bundles_root: Path) -> None:
    result = CliRunner().invoke(main, ["bundle", "show", "no-such-bundle"])
    assert result.exit_code == EXIT_CONFIG
    assert "no bundle" in result.output
