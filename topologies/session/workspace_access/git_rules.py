# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A workspace as a git repository: its first commit, its worktrees and the read-only diff of a
worktree."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

from topologies.session.session_management import state_folders

_FALLBACK_NAME = "Substrate"
_FALLBACK_EMAIL = "substrate@localhost"
_FIRST_COMMIT_MESSAGE = "Substrate: the workspace as it was when the session opened"

_LOCKS: dict[Path, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def _lock_for(path: Path) -> threading.Lock:
    with _LOCKS_GUARD:
        return _LOCKS.setdefault(path, threading.Lock())


def _git(
    path: Path, *args: str, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", "-C", str(path), *args], capture_output=True, text=True, env=env, timeout=600
    )


def is_inside_repository(path: Path) -> bool:
    result = _git(path, "rev-parse", "--is-inside-work-tree")
    return result.returncode == 0 and result.stdout.strip() == "true"


def _commit_env(path: Path) -> dict[str, str]:
    env = dict(os.environ)
    if not _git(path, "config", "user.email").stdout.strip():
        env.update(
            GIT_AUTHOR_NAME=_FALLBACK_NAME,
            GIT_AUTHOR_EMAIL=_FALLBACK_EMAIL,
            GIT_COMMITTER_NAME=_FALLBACK_NAME,
            GIT_COMMITTER_EMAIL=_FALLBACK_EMAIL,
        )
    return env


def ensure_repository(path: Path) -> bool:
    path = Path(path).expanduser().resolve()
    path.mkdir(parents=True, exist_ok=True)
    if shutil.which("git") is None:
        return False
    with _lock_for(path):
        return _init_with_first_commit(path)


def _init_with_first_commit(path: Path) -> bool:
    if is_inside_repository(path):
        return False
    for args in (("init", "-q"), ("add", "-A")):
        result = _git(path, *args)
        if result.returncode != 0:
            raise RuntimeError(f"git {args[0]} in {path} failed: {result.stderr.strip()}")
    result = _git(
        path, "commit", "-q", "--allow-empty", "-m", _FIRST_COMMIT_MESSAGE, env=_commit_env(path)
    )
    if result.returncode != 0:
        raise RuntimeError(f"git commit in {path} failed: {result.stderr.strip()}")
    return True


def make_worktree(repo: Path, branch: str, dest: Path) -> Path:
    repo = Path(repo).expanduser().resolve()
    dest = Path(dest).expanduser().resolve()
    if not repo.is_dir() or not is_inside_repository(repo):
        raise ValueError(f"{repo} is not a git repository")
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    exists = _git(repo, "show-ref", "--verify", "--quiet", f"refs/heads/{branch}").returncode == 0
    add = (
        ("worktree", "add", str(dest), branch)
        if exists
        else ("worktree", "add", "-b", branch, str(dest), "HEAD")
    )
    result = _git(repo, *add)
    if result.returncode != 0:
        raise RuntimeError(f"git worktree add {dest} failed: {result.stderr.strip()}")
    return dest


def worktree_diff(wt: Path) -> dict[str, object]:
    wt = Path(wt).expanduser().resolve()
    if not (wt / ".git").exists():
        raise ValueError(f"{wt} is not a git worktree")
    index = _git(wt, "rev-parse", "--git-path", "index").stdout.strip()
    index_path = (wt / index) if index and not Path(index).is_absolute() else Path(index)
    with tempfile.TemporaryDirectory(prefix="substrate-wtdiff-") as tmp:
        scratch = Path(tmp) / "index"
        if index_path.is_file():
            shutil.copyfile(index_path, scratch)
        env = {**os.environ, "GIT_INDEX_FILE": str(scratch)}
        _git(wt, "add", "-A", "--intent-to-add", env=env)
        diff = _git(wt, "diff", env=env).stdout
        names = _git(wt, "diff", "--name-status", env=env).stdout
    return {"diff": diff, "files": names.strip().splitlines()}


def make_detached_worktree(repo: Path, ref: str, dest: Path) -> Path:
    repo = Path(repo).expanduser().resolve()
    dest = Path(dest).expanduser().resolve()
    if not repo.is_dir() or not is_inside_repository(repo):
        raise ValueError(f"{repo} is not a git repository")
    if dest.exists():
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    result = _git(repo, "worktree", "add", "--detach", str(dest), ref)
    if result.returncode != 0:
        raise RuntimeError(f"git worktree add {dest} at {ref} failed: {result.stderr.strip()}")
    return dest


def session_worktree_diff(wt: Path) -> dict[str, object]:
    wt = Path(wt).expanduser().resolve()
    root = (state_folders.sessions_base() / state_folders.WORKTREES_FOLDER).resolve()
    if not wt.is_relative_to(root) or wt == root:
        raise ValueError(f"{wt} is not a session worktree")
    return worktree_diff(wt)


__all__ = [
    "ensure_repository",
    "is_inside_repository",
    "make_detached_worktree",
    "make_worktree",
    "session_worktree_diff",
    "worktree_diff",
]
