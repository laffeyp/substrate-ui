# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's folders under the state root, the runs and the sessions, resolved when asked."""

from __future__ import annotations

from pathlib import Path

from substrate import substrate_home


def runs_dir() -> Path:
    return substrate_home() / "runs"


def sessions_base() -> Path:
    return substrate_home() / "sessions"
