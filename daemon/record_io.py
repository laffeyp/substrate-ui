# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reading a record that may be mid-write: its tail sequence and its msgspec builtins."""

from __future__ import annotations

from pathlib import Path

import msgspec
from substrate_boundary import api

RECORD_IO_ERRORS: tuple[type[BaseException], ...] = (
    api.RecordGapError,
    api.FsyncError,
    OSError,
)


def tail_seq(record_root: Path) -> int:
    try:
        last = api.read_last_envelope(record_root)
    except RECORD_IO_ERRORS:
        return -1
    return int(last["seq"]) if last is not None else -1


def to_builtins(obj: object) -> object:
    return msgspec.to_builtins(obj)
