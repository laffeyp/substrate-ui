# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a sign-in that is closed is stopped and leaves the table of sign-ins."""

from __future__ import annotations

import signal

import pytest
import server
from support.file_routes import wait_for

from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers.driver import Driver


def test_a_closed_login_pty_leaves_the_table(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    sleeper = Driver(name="sleeper", login_command=("sleep", "30"))
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, "sleeper", sleeper)
    sign_in_id = app.sign_ins.start("sleeper")
    sign_in = app.sign_ins.find("sleeper", sign_in_id)
    assert sign_in is not None
    assert app.sign_ins.close(sign_in_id) is True
    assert app.sign_ins.find("sleeper", sign_in_id) is None
    assert app.sign_ins.close(sign_in_id) is False
    wait_for(lambda: sign_in.output_after(0).ended, "the end of the command", 5.0)
    assert sign_in.output_after(0).exit_code == -signal.SIGTERM
