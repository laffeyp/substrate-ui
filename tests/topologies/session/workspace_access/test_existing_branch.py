# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""O-24: a worktree on an existing branch leaves the branch where it is."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from topologies.session.workspace_access.git_rules import ensure_repository
from topologies.session.workspace_access.git_rules import make_worktree


def _git(path: Path, *arguments: str) -> str:
    return subprocess.run(
        ["git", "-C", str(path), *arguments], capture_output=True, text=True, check=True
    ).stdout.strip()


def _repository_with_branch_ahead(tmp_path: Path) -> tuple[Path, str]:
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "base.txt").write_text("base\n")
    ensure_repository(repo)
    _git(repo, "checkout", "-q", "-b", "feature")
    (repo / "feature.txt").write_text("ahead\n")
    _git(repo, "add", "-A")
    _git(
        repo,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@localhost",
        "commit",
        "-q",
        "-m",
        "feature work",
    )
    tip = _git(repo, "rev-parse", "feature")
    _git(repo, "checkout", "-q", "-")
    return repo, tip


def test_an_existing_branch_that_is_ahead_keeps_its_commits(tmp_path: Path) -> None:
    repo, tip = _repository_with_branch_ahead(tmp_path)
    wt = make_worktree(repo, "feature", tmp_path / "wt" / "s_1")
    assert _git(repo, "rev-parse", "feature") == tip
    assert _git(wt, "rev-parse", "HEAD") == tip
    assert _git(wt, "rev-parse", "--abbrev-ref", "HEAD") == "feature"
    assert (wt / "feature.txt").read_text() == "ahead\n"


def test_a_new_branch_starts_at_the_head_of_the_repository(tmp_path: Path) -> None:
    repo, _ = _repository_with_branch_ahead(tmp_path)
    wt = make_worktree(repo, "fresh", tmp_path / "wt" / "s_2")
    assert _git(wt, "rev-parse", "HEAD") == _git(repo, "rev-parse", "HEAD")
    assert _git(wt, "rev-parse", "--abbrev-ref", "HEAD") == "fresh"


def test_a_branch_checked_out_in_another_worktree_still_fails_with_gits_message(
    tmp_path: Path,
) -> None:
    repo, tip = _repository_with_branch_ahead(tmp_path)
    make_worktree(repo, "feature", tmp_path / "wt" / "s_3")
    with pytest.raises(RuntimeError, match="already"):
        make_worktree(repo, "feature", tmp_path / "wt" / "s_4")
    assert _git(repo, "rev-parse", "feature") == tip
