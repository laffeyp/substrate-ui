# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 093c: temp-directory paths never enter the workspace list.

Regression for the 2026-10-01 finding: 61 of 64 rows in the user's
recent-workspaces.json were deleted pytest tmpdirs.
"""

from __future__ import annotations

import json
import tempfile
from collections.abc import Iterator
from pathlib import Path

import pytest

from substrate import substrate_home  # noqa: E402

from topologies.session.workspace_access import recent_workspaces as workspaces  # noqa: E402


@pytest.fixture(autouse=True)
def _no_remembered_rows() -> Iterator[None]:
    file = substrate_home() / "recent-workspaces.json"
    file.unlink(missing_ok=True)
    yield
    file.unlink(missing_ok=True)


def _remembered() -> list[str]:
    file = substrate_home() / "recent-workspaces.json"
    if not file.exists():
        return []
    return [row["path"] for row in json.loads(file.read_text())]


def test_temp_paths_are_refused_by_shape() -> None:
    temp_paths = [
        "/private/var/folders/zy/x/T/pytest-of-u/pytest-442/t0",
        "/tmp/scratch",
        tempfile.gettempdir() + "/anything",
        "/Users/someone/work/pytest-of-someone/pytest-1/x",
    ]
    for path in temp_paths:
        workspaces.remember_workspace(path)
        assert _remembered() == []
    workspaces.remember_workspace("/Users/someone/Documents/project")
    assert _remembered() == ["/Users/someone/Documents/project"]


def test_state_root_paths_are_exempt() -> None:
    sandbox = str(substrate_home() / "sandbox")
    workspaces.remember_workspace(sandbox)
    assert _remembered() == [sandbox]


def test_remember_workspace_refuses_temp_paths(tmp_path: Path) -> None:
    file = substrate_home() / "recent-workspaces.json"
    before = file.read_bytes() if file.exists() else None
    workspaces.remember_workspace(str(tmp_path))
    after = file.read_bytes() if file.exists() else None
    assert before == after


def test_recent_workspaces_hides_stored_temp_rows(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = Path("/Users/someone/Documents/project")
    is_directory = Path.is_dir

    def directory_exists(path: Path) -> bool:
        return path == real or is_directory(path)

    monkeypatch.setattr(Path, "is_dir", directory_exists)
    file = substrate_home() / "recent-workspaces.json"
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(
        json.dumps(
            [
                {"path": str(tmp_path), "shape": "path"},
                {"path": str(real), "shape": "path"},
            ]
        )
    )
    try:
        paths = [row["path"] for row in workspaces.recent_workspaces([])]
    finally:
        file.unlink()
    assert str(tmp_path) not in paths
    assert str(real) in paths


def test_relative_paths_are_refused_and_hidden(tmp_path: Path) -> None:
    file = substrate_home() / "recent-workspaces.json"
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps([{"path": ".", "shape": "path"}]))
    try:
        assert "." not in [row["path"] for row in workspaces.recent_workspaces([])]
        workspaces.remember_workspace("relative/dir")
        assert "relative/dir" not in file.read_text()
    finally:
        file.unlink()
