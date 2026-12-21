# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`python -m command_line` lists the program's seven verbs."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from click.testing import CliRunner

from command_line.__main__ import main

VERBS = ("builder", "bundle", "chat", "daemon", "handoff", "language", "session")
REPOSITORY = Path(__file__).resolve().parents[2]


def test_the_group_lists_the_seven_verbs() -> None:
    result = CliRunner().invoke(main, ["--help"])
    assert result.exit_code == 0, result.output
    listed = [line.split()[0] for line in result.output.split("Commands:")[1].splitlines() if line]
    assert tuple(sorted(listed)) == VERBS


def test_python_dash_m_command_line_lists_the_seven_verbs() -> None:
    done = subprocess.run(
        [sys.executable, "-m", "command_line", "--help"],
        cwd=REPOSITORY,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
    assert done.returncode == 0, done.stderr[-2000:]
    for verb in VERBS:
        assert verb in done.stdout
