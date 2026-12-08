# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reading a record that may be mid-write: its tail sequence and its msgspec builtins."""

from __future__ import annotations

from pathlib import Path

import msgspec
from substrate_boundary import api

# The errors a "record mid-write; poll again" site catches, and only these: `RecordGapError` (a
# torn sealed tail), `FsyncError` (a durability write hole), `OSError` (the file not yet created).
# Anything else propagates to the caller's response.
_RECORD_IO_ERRORS: tuple[type[BaseException], ...] = (
    api.RecordGapError,
    api.FsyncError,
    OSError,
)


def _tail_seq(record_root: Path) -> int:
    """The record's highest seq from its last frame alone; -1 when it has none."""
    try:
        last = api.read_last_envelope(record_root)
    except _RECORD_IO_ERRORS:
        return -1
    return int(last["seq"]) if last is not None else -1


def _builtins(obj: object) -> object:
    """msgspec Struct (frozen projection result) -> JSON-able builtins."""
    return msgspec.to_builtins(obj)
