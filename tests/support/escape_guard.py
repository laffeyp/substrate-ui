# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The folders a test must leave alone, and the check that none of them changed while it ran."""

from __future__ import annotations

import os
import pwd
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from pathlib import Path


def real_user_home() -> Path:
    return Path(pwd.getpwuid(os.getuid()).pw_dir)


def watched_folders(homes: Sequence[Path]) -> list[Path]:
    folders: list[Path] = []
    for home in homes:
        folders.extend([home / ".substrate", home / ".substrate" / "sessions"])
    return folders


def snapshot(folders: Sequence[Path]) -> dict[str, float]:
    entries: dict[str, float] = {}
    for folder in folders:
        if not folder.exists():
            continue
        try:
            for entry in folder.iterdir():
                try:
                    entries[str(entry)] = entry.stat().st_mtime
                except OSError:
                    continue
        except OSError:
            continue
    return entries


@contextmanager
def watching(folders: Sequence[Path]) -> Iterator[None]:
    before = snapshot(folders)
    yield
    after = snapshot(folders)
    added = set(after) - set(before)
    changed = {path for path in set(before) & set(after) if before[path] != after[path]}
    assert not added and not changed, (
        f"escape detected:\n"
        f"  added: {sorted(added)[:10]}\n"
        f"  changed: {sorted(changed)[:10]}\n"
        f"a tool in this test wrote outside its own temporary folder, past the path jail and "
        f"sandbox-exec. This is a genuine sandbox escape, not a test-setup artefact."
    )
