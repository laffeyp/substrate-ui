# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run records on disk: the session worktree diff and the bundle index, until their cards move
them."""

from __future__ import annotations

from pathlib import Path

from substrate_boundary import api

from orchestration import state_folders


def session_worktree_diff(wt: Path) -> dict[str, object]:
    from substrate_boundary import workspace

    wt = Path(wt).expanduser().resolve()
    root = (state_folders.sessions_base() / "wt").resolve()
    if not wt.is_relative_to(root) or wt == root:
        raise ValueError(f"{wt} is not a session worktree")
    return workspace.worktree_diff(wt)


def bundles_index() -> list[dict[str, object]]:
    list_bundles = api.list_bundles

    out: list[dict[str, object]] = []
    for b in list_bundles():
        prose_slots = [b.methodology, b.style, b.per_turn]
        slot_count = sum(1 for slot in prose_slots if slot)
        out.append(
            {
                "name": b.name,
                "description": b.description,
                "tools_enabled": list(b.tools_enabled),
                "slot_count": slot_count,
            }
        )
    return out
