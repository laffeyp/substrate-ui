# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Where the daemon's files are: the state-root directories and the static frontend."""

from __future__ import annotations

import re

import os
from pathlib import Path

from substrate_boundary import api


def sessions_dir_root() -> str:
    return str(api.substrate_home() / "sessions")


_WEB_SRC = Path(__file__).resolve().parent.parent / "web"
_WEB_DIST = _WEB_SRC / "dist"
WEB = _WEB_DIST if _WEB_DIST.is_dir() else _WEB_SRC


def runs_dir() -> Path:
    return api.substrate_home() / "runs"


def sessions_base() -> Path:
    return api.substrate_home() / "sessions"


def bench_results() -> Path:
    raw = os.environ.get("BENCH_RESULTS")
    if raw:
        return Path(raw)
    return api.substrate_home() / "bench_results"


SAFE_RECORD_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
