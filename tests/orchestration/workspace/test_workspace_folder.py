# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The folder a client names as a workspace, and holding a path inside it."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.workspace_access.exceptions import WorkspaceEscapeError
from topologies.session.workspace_access.folder import resolve_workspace_argument
from topologies.session.workspace_access.folder import workspace_target


def test_the_sandbox_name_expands_under_the_state_root(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    assert resolve_workspace_argument("~/.substrate/sandbox") == str(tmp_path / "sandbox")
    assert resolve_workspace_argument("~/.substrate/sandbox/a/b") == str(tmp_path / "sandbox/a/b")


def test_an_absolute_path_passes_and_a_relative_one_is_refused(tmp_path: Path) -> None:
    assert resolve_workspace_argument(str(tmp_path)) == str(tmp_path)
    with pytest.raises(ValueError, match="workspace must be an absolute path"):
        resolve_workspace_argument("relative/dir")


def test_a_path_inside_the_workspace_is_held_and_one_outside_is_refused(tmp_path: Path) -> None:
    (tmp_path / "sub").mkdir()
    assert workspace_target(tmp_path, "sub") == tmp_path.resolve() / "sub"
    assert workspace_target(tmp_path, ".") == tmp_path.resolve()
    for rel in ("../x", "/etc/passwd", "a\x00b", "sub/../../x"):
        with pytest.raises(WorkspaceEscapeError):
            workspace_target(tmp_path, rel)
