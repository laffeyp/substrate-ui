# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session's worktree has a branch of its own, is made once, and shows its changes and
its new files in a diff. A folder that is no repository gets none."""

from __future__ import annotations

from pathlib import Path

import pytest
from support.git_commands import git, git_value

from topologies.session.session_management import state_folders
from topologies.session.workspace_access.git_rules import make_worktree, session_worktree_diff

BRANCH = "substrate/sess-abc"


@pytest.fixture
def worktrees(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    sessions = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sessions)
    return sessions / "wt"


@pytest.fixture
def repository(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    root.mkdir()
    git(root, "init", "-q")
    git(root, "config", "user.email", "t@t")
    git(root, "config", "user.name", "t")
    (root / "a.txt").write_text("hello")
    git(root, "add", "-A")
    git(root, "commit", "-qm", "init")
    return root


def test_session_worktree_isolates_a_session_on_a_branch(worktrees: Path, repository: Path) -> None:
    worktree = make_worktree(repository, BRANCH, worktrees / "sess-abc")

    assert worktree.is_dir() and (worktree / "a.txt").read_text() == "hello"
    assert git_value(worktree, "rev-parse", "--abbrev-ref", "HEAD") == BRANCH


def test_a_worktree_that_stands_is_given_back(worktrees: Path, repository: Path) -> None:
    worktree = make_worktree(repository, BRANCH, worktrees / "sess-abc")

    assert make_worktree(repository, BRANCH, worktrees / "sess-abc") == worktree


def test_the_diff_of_a_worktree_shows_changes_and_new_files(
    worktrees: Path, repository: Path
) -> None:
    worktree = make_worktree(repository, BRANCH, worktrees / "sess-abc")
    (worktree / "a.txt").write_text("changed")
    (worktree / "new.py").write_text("print('hi')\n")

    changes = session_worktree_diff(worktree)

    assert "a.txt" in changes["diff"] and "new.py" in changes["diff"]
    assert any("new.py" in line for line in changes["files"])


def test_a_folder_that_is_no_repository_gets_no_worktree(worktrees: Path, tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="not a git repo"):
        make_worktree(tmp_path / "notarepo", "b", worktrees / "s")
