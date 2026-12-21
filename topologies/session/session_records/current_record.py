# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record of the run a Producer is in, for a body that reads what its session has written."""

from __future__ import annotations

from pathlib import Path

from substrate import current_record_root


def own_record() -> Path:
    root = current_record_root()
    if root is None:
        raise RuntimeError("a session model step ran outside a run; it has no record to read")
    return root
