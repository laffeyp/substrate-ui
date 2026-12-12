# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Throwaway git repositories for the tests of the check scripts under scripts/."""

from __future__ import annotations

import subprocess
from pathlib import Path


def git(root: Path, *arguments: str) -> None:
    subprocess.run(
        [
            "git",
            "-C",
            str(root),
            "-c",
            "user.name=gate",
            "-c",
            "user.email=gate@example.com",
            *arguments,
        ],
        check=True,
        capture_output=True,
    )


def write_tracked(root: Path, files: dict[str, str]) -> None:
    """Write each file under `root`, creating the repository if need be, and stage them all."""
    root.mkdir(parents=True, exist_ok=True)
    if not (root / ".git").exists():
        git(root, "init", "-q")
    for relative, text in files.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    git(root, "add", "-A")
