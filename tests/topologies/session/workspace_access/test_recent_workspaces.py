# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Tests of the folders used lately: what their file may hold, and the order they are shown in."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from topologies.session.workspace_access.recent_workspaces import (
    recent_workspaces,
    remember_workspace,
)

SHOWN = str(Path(__file__).resolve().parent)
ALSO_SHOWN = str(Path(__file__).resolve().parents[1])


@pytest.fixture
def home(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    return tmp_path


def _stored(home: Path) -> list[dict[str, str]]:
    held = json.loads((home / "recent-workspaces.json").read_text(encoding="utf-8"))
    assert isinstance(held, list)
    return held


@pytest.mark.parametrize("held", [b"{broken", b"{}", b"", b'["\xff"]', b"[" * 100_000])
def test_a_damaged_file_shows_no_folder_and_is_written_whole_again(home: Path, held: bytes) -> None:
    (home / "recent-workspaces.json").write_bytes(held)

    assert [row["shape"] for row in recent_workspaces([])] == ["sandbox"]

    remember_workspace("/Users/someone/project")
    assert _stored(home) == [{"path": "/Users/someone/project", "shape": "path"}]


def test_a_folder_remembered_again_comes_first_and_stands_once(home: Path) -> None:
    rows = [{"path": "/Users/a/"}, 7, {"path": 3}, {"path": "/Users/b", "shape": "worktree"}]
    (home / "recent-workspaces.json").write_text(json.dumps(rows), encoding="utf-8")

    remember_workspace("/Users/b")

    assert _stored(home) == [
        {"path": "/Users/b", "shape": "path"},
        {"path": "/Users/a", "shape": "path"},
    ]


def test_sixty_four_folders_are_kept(home: Path) -> None:
    for number in range(70):
        remember_workspace(f"/Users/someone/{number}")

    assert [row["path"] for row in _stored(home)][::63] == ["/Users/someone/69", "/Users/someone/6"]


def test_stored_folders_come_before_those_of_the_sessions(home: Path) -> None:
    stored = [
        {"path": SHOWN, "shape": "path"},
        {"path": ALSO_SHOWN},
        {"path": "/Users/gone", "shape": "path"},
    ]
    (home / "recent-workspaces.json").write_text(json.dumps(stored), encoding="utf-8")
    sessions = [
        {"workspace": f"{SHOWN}/", "workspace_shape": "flat"},
        {"workspace": ""},
        {"workspace": "/Users/x/.substrate/sessions/s_1/work", "workspace_shape": "flat"},
        {"workspace": ALSO_SHOWN, "workspace_shape": "flat"},
    ]

    assert recent_workspaces(sessions) == [
        {"path": SHOWN, "shape": "path"},
        {"path": ALSO_SHOWN, "shape": "flat"},
        {"path": str(home / "sessions"), "shape": "per-session-sandboxes"},
        {"path": str(home / "sandbox"), "shape": "sandbox"},
    ]


def test_no_folder_of_a_relative_home_is_shown(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUBSTRATE_HOME", "relative-home")
    sessions = [{"workspace": "/Users/x/.substrate/sessions/s_1/work", "workspace_shape": "flat"}]

    assert recent_workspaces(sessions) == []
