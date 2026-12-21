# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the comparison of one file reads that file alone, a new, an ignored and an unchanged
one among them, and that a change made in the second of the commit is seen."""

from __future__ import annotations

import subprocess
import time
from pathlib import Path
from typing import Any

import pytest

from backend.workspace.git import workspace_diff, workspace_hunks
from support.git_commands import git


def repo(root: Path) -> Path:
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "t@example.invalid")
    git(root, "config", "user.name", "t")
    (root / "a.ts").write_text("export const a = 1;\n")
    (root / ".gitignore").write_text("skip.txt\n")
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "base")
    return root


def test_a_same_second_same_size_edit_is_always_seen(tmp_path: Path) -> None:
    roots = []
    for k in range(3):
        root = repo(tmp_path / f"ws{k}")
        (root / "a.ts").write_text("export const a = 2;\n")
        roots.append(root)
    time.sleep(1.1)
    for k, root in enumerate(roots):
        hunks = workspace_hunks(root, "a.ts")["hunks"]
        assert [h["lines"] for h in hunks] == [["-export const a = 1;", "+export const a = 2;"]], k  # type: ignore[union-attr, index]
        files = workspace_diff(root)["files"]
        assert {"path": "a.ts", "status": "M"} in files, k  # type: ignore[operator]


def test_one_file_runs_git_on_the_real_index(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = repo(tmp_path / "ws")
    (root / "a.ts").write_text("export const a = 22;\n")
    (root / "new.ts").write_text("x\ny\n")
    (root / "skip.txt").write_text("ignored\n")

    run = subprocess.run

    def run_on_the_real_index(
        command: list[str], **settings: object
    ) -> subprocess.CompletedProcess[Any]:
        assert "GIT_INDEX_FILE" not in str(settings.get("env")), "a scratch index was built"
        return run(command, **settings)

    monkeypatch.setattr(subprocess, "run", run_on_the_real_index)
    index = (root / ".git" / "index").read_bytes()
    got = {
        name: [
            (h["old_start"], h["old_count"], h["new_start"], h["new_count"], h["lines"])
            for h in workspace_hunks(root, name)["hunks"]
        ]  # type: ignore[union-attr, index]
        for name in ("a.ts", "new.ts", "skip.txt")
    }
    assert got == {
        "a.ts": [(1, 1, 1, 1, ["-export const a = 1;", "+export const a = 22;"])],
        "new.ts": [(0, 0, 1, 2, ["+x", "+y"])],
        "skip.txt": [],
    }
    assert (root / ".git" / "index").read_bytes() == index
