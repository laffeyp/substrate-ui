# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the server reads the terminal of a sign-in to its end when the terminal's descriptor
is numbered above 1100. The test opens 1,150 descriptors first."""

from __future__ import annotations

import os
import shlex
import sys
from pathlib import Path

import pytest
import server
from support.file_routes import wait_for

from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers.driver import Driver

FAKE_CLI = Path(__file__).parents[2] / "fixtures" / "fake_cli.py"


@pytest.fixture
def echoing_login(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    name = "descriptor-login"
    folder = tmp_path / "bin"
    folder.mkdir()
    script = folder / name
    script.write_text(
        f"#!/bin/sh\nexec {shlex.quote(sys.executable)} {shlex.quote(str(FAKE_CLI))} echo\n"
    )
    script.chmod(0o755)
    monkeypatch.setenv("PATH", f"{folder}{os.pathsep}{os.environ['PATH']}")
    driver = Driver(name=name, login_command=(name,))
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, name, driver)
    return name


def test_a_pty_master_numbered_above_1100_is_drained_to_its_end(
    app: server.App, descriptor_bound: int, watched: list[int], echoing_login: str
) -> None:
    sign_in_id = app.sign_ins.start(echoing_login)
    sign_in = app.sign_ins.find(echoing_login, sign_in_id)
    assert sign_in is not None
    try:
        wait_for(lambda: sign_in.output_after(0).data.endswith(b"Enter code: "), "the prompt", 15.0)
        assert sign_in.write(b"hello\n")
        wait_for(lambda: sign_in.output_after(0).ended, "the drain reaching the child's end", 15.0)
        output = sign_in.output_after(0).data
        assert b"got: hello" in output, output
        assert len(set(watched)) == 1
        assert min(watched) > descriptor_bound
    finally:
        app.sign_ins.close(sign_in_id)
