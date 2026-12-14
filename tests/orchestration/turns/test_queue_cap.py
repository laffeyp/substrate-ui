# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The turn queue cap configured in TOML and its fallbacks."""

from __future__ import annotations

from pathlib import Path

from orchestration.turns.queue_cap import load_daemon_config


def test_config_override_reads_turn_queue_cap_from_toml(tmp_path: Path) -> None:
    cfg = tmp_path / "config.toml"
    cfg.write_text("[session]\nturn_queue_cap = 7\n")
    loaded = load_daemon_config(cfg)
    assert loaded["turn_queue_cap"] == 7


def test_config_missing_file_uses_defaults(tmp_path: Path) -> None:
    loaded = load_daemon_config(tmp_path / "does-not-exist.toml")
    assert loaded["turn_queue_cap"] == 4


def test_config_malformed_toml_falls_back_to_defaults(tmp_path: Path) -> None:
    cfg = tmp_path / "config.toml"
    cfg.write_text("[session\nturn_queue_cap = oops\n")
    loaded = load_daemon_config(cfg)
    assert loaded["turn_queue_cap"] == 4
