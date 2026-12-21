# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that `/api/worktree_diff` shows a session's worktree with its new files, refuses any other
repository, and changes no index: a GET is safe (RFC 9110, section 9.2.1)."""

from __future__ import annotations

from pathlib import Path

import pytest
from support.git_commands import git
from support.serving import call

from topologies.session.session_management import state_folders
from topologies.session.workspace_access.git_rules import make_worktree

pytestmark = pytest.mark.usefixtures("own_sessions_folder")


def _repository(root: Path) -> Path:
    root.mkdir(parents=True)
    git(root, "init", "-q")
    git(root, "config", "user.email", "t@t")
    git(root, "config", "user.name", "t")
    (root / "a.txt").write_text("a\n")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "init")
    return root


def test_worktree_diff_refuses_a_repository_outside_the_session_worktrees(
    base: str, tmp_path: Path
) -> None:
    repository = _repository(tmp_path / "elsewhere")
    (repository / "untracked.txt").write_text("secret\n")
    before = git(repository, "status", "--porcelain")
    _status, answer = call("GET", base + f"/api/worktree_diff?path={repository}")
    assert answer["diff"] == "" and "not a session worktree" in answer["error"]
    assert git(repository, "status", "--porcelain") == before == "?? untracked.txt\n"


def test_worktree_diff_shows_new_files_without_writing_the_index(base: str, tmp_path: Path) -> None:
    repository = _repository(tmp_path / "repo")
    worktree = make_worktree(
        repository, "substrate/s_sec", state_folders.sessions_base() / "wt" / "s_sec"
    )
    (worktree / "new.py").write_text("print('hi')\n")
    (worktree / "a.txt").write_text("changed\n")
    before = git(worktree, "status", "--porcelain")
    status, answer = call("GET", base + f"/api/worktree_diff?path={worktree}")
    assert status == 200
    assert "new.py" in answer["diff"] and "a.txt" in answer["diff"]
    assert git(worktree, "status", "--porcelain") == before
