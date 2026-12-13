# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A daemon served in this process, with the command line's client pointed at its port."""

from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from unittest import mock

import server
from _serving import serving


@contextmanager
def served_daemon(sessions_folder: Path) -> Iterator[tuple[server.App, str]]:
    app = server.App()
    app.install_registry(sessions_folder)
    with serving(app) as base:
        pointing_at_it = {
            "SUBSTRATE_DAEMON_HOST": "127.0.0.1",
            "SUBSTRATE_DAEMON_PORT": base.rsplit(":", 1)[1],
            "SUBSTRATE_DAEMON_SOCK": "/nonexistent/socket",
        }
        with mock.patch.dict(os.environ, pointing_at_it):
            yield app, base
