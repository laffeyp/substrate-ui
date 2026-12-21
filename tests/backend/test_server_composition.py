# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the server's address has one source, which the command line reads too, and that two
apps in one process share no session."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import server
from support.serving import call, serving

from command_line import daemon_client

REPOSITORY = Path(__file__).resolve().parents[2]


def test_the_default_address_is_the_cli_fallback() -> None:
    assert (server.HOST, server.PORT) == daemon_client.tcp_host_port()
    address = {"SUBSTRATE_DAEMON_HOST": "127.0.0.1", "SUBSTRATE_DAEMON_PORT": "9123"}
    printed = subprocess.run(
        [sys.executable, "-c", "import server; print(server.HOST, server.PORT)"],
        cwd=REPOSITORY,
        env={**os.environ, **address},
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert printed.split() == ["127.0.0.1", "9123"]


def test_two_apps_share_no_state(tmp_path: Path) -> None:
    one, two = server.App(tmp_path / "one"), server.App(tmp_path / "two")
    with serving(one) as first, serving(two) as second:
        status, created = call("POST", first + "/api/session", {"driver": "deterministic"})
        assert status == 200, created
        held = [manifest.session_id for manifest in one.sessions.catalog.list_all()]
        assert held == [created["session_id"]]
        assert two.sessions.catalog.list_all() == []
        status, listed = call("GET", second + "/api/session")
        assert status == 200 and created["session_id"] not in str(listed)
