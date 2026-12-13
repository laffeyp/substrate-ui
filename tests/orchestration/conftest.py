# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The escape guard: a test that opts in fails when anything under the home's .substrate changed."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest


def _snapshot(paths: list[Path]) -> dict[str, float]:
    snap: dict[str, float] = {}
    for p in paths:
        if not p.exists():
            continue
        try:
            for entry in p.iterdir():
                try:
                    snap[str(entry)] = entry.stat().st_mtime
                except OSError:
                    continue
        except (OSError, PermissionError):
            continue
    return snap


@pytest.fixture
def no_escape_guard(tmp_path: Path) -> Iterator[None]:
    home = Path.home()
    substrate_home = home / ".substrate"
    sessions_home = substrate_home / "sessions"

    watched = [substrate_home, sessions_home]
    before = _snapshot(watched)

    yield

    after = _snapshot(watched)
    added = set(after) - set(before)
    changed = {p for p in set(before) & set(after) if before[p] != after[p]}

    assert not added and not changed, (
        f"escape from tmp_path detected:\n"
        f"  added: {sorted(added)[:10]}\n"
        f"  changed: {sorted(changed)[:10]}\n"
        f"host-side paths outside tmp_path ({tmp_path}) were modified. "
        f"A tool in this test escaped the Layer 1 path jail and Layer 2 "
        f"sandbox-exec (bash). Investigate — this is a genuine sandbox "
        f"escape, not a test-setup artefact."
    )
