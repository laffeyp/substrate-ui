# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Makes the folders a session is given as its workspace."""

from __future__ import annotations

from pathlib import Path


def folder_of_repositories(tmp_path: Path) -> Path:
    root = tmp_path / "projects"
    (root / "one" / ".git").mkdir(parents=True)
    (root / "notes.md").write_text("loose material\n")
    return root
