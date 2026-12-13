# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run records on disk: the session worktree diff, until its card moves it."""

from __future__ import annotations

from pathlib import Path

from orchestration import state_folders


def session_worktree_diff(wt: Path) -> dict[str, object]:
    from substrate_boundary import workspace

    wt = Path(wt).expanduser().resolve()
    root = (state_folders.sessions_base() / "wt").resolve()
    if not wt.is_relative_to(root) or wt == root:
        raise ValueError(f"{wt} is not a session worktree")
    return workspace.worktree_diff(wt)
