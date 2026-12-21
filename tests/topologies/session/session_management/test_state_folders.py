# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The runs folder and the sessions folder follow the state root each time they are asked."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.session_management import state_folders


def test_each_folder_is_resolved_at_use(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path / "one"))
    assert state_folders.runs_dir() == tmp_path / "one" / "runs"
    assert state_folders.sessions_base() == tmp_path / "one" / "sessions"
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path / "two"))
    assert state_folders.runs_dir() == tmp_path / "two" / "runs"
    assert state_folders.sessions_base() == tmp_path / "two" / "sessions"
