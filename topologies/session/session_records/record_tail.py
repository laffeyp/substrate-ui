# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reading a record that may be mid-write: its tail sequence."""

from __future__ import annotations

from pathlib import Path

from substrate import FsyncError, RecordGapError, read_last_envelope

RECORD_IO_ERRORS: tuple[type[BaseException], ...] = (
    RecordGapError,
    FsyncError,
    OSError,
)


def tail_seq(record_root: Path) -> int:
    try:
        last = read_last_envelope(record_root)
    except RECORD_IO_ERRORS:
        return -1
    return int(last["seq"]) if last is not None else -1
