# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Where the daemon's files are: the static frontend and the benchmark results."""

from __future__ import annotations

import os
from pathlib import Path

from substrate import substrate_home


_ROOT = Path(__file__).resolve().parent.parent
_WEB_SRC = _ROOT / "src" / "renderer"
_WEB_DIST = _ROOT / "web" / "dist"
WEB = _WEB_DIST if _WEB_DIST.is_dir() else _WEB_SRC


def bench_results() -> Path:
    raw = os.environ.get("BENCH_RESULTS")
    if raw:
        return Path(raw)
    return substrate_home() / "bench_results"
