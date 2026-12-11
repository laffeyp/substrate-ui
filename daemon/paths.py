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


# Static frontend: Vite builds web/*.ts and web/*.html to web/dist/. The server serves dist/ when
# it exists, else web/; `/` answers with reveal.html from that directory.
_WEB_SRC = Path(__file__).resolve().parent.parent / "web"
_WEB_DIST = _WEB_SRC / "dist"
WEB = _WEB_DIST if _WEB_DIST.is_dir() else _WEB_SRC


# The runs root is under the state root (`~/.substrate/`), not beside server.py. In the packaged
# .app the server's directory is `Contents/Resources/app.asar.unpacked/`, which macOS refuses
# writes to on a notarized bundle installed under /Applications: a record write there fails with
# `PermissionError: [Errno 1] Operation not permitted`, and the HTTP layer answers
# `"status":"incomplete"`. Sessions already live in `~/.substrate/`, so every writable record
# path sits in one tree, in source and packaged mode.
def runs_dir() -> Path:
    """Generated and live run records: `<state root>/runs`.

    Resolved at each use, never at import: an import-time constant freezes the state root before
    tests or the launcher set SUBSTRATE_HOME, and a test run then writes into the real
    ~/.substrate. Nothing is created here; `api.Runtime(root)` creates the record dir (and its
    parents) when it writes."""
    return api.substrate_home() / "runs"


# Session dirs (`sessions_base()`) are per-conversation agent workspaces: a dedicated dir, never
# the server cwd. A bare `?workspace=<name>` resolves under there; an absolute path is a project
# the user picked.
def sessions_base() -> Path:
    """Per-conversation session dirs: `<state root>/sessions`, resolved at each use, never at
    import."""
    return api.substrate_home() / "sessions"


# The assay seam: a results file (arms x cases x trials) read as one arm comparison.
# Read-only projections like the record ones, but across runs: many records compared.
def bench_results() -> Path:
    raw = os.environ.get("BENCH_RESULTS")
    if raw:
        return Path(raw)
    return api.substrate_home() / "bench_results"


SAFE_RECORD_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
