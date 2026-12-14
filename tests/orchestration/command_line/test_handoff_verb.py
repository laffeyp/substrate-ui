# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `handoff` verb prints one line of topology calls for each turn of a session record."""

from __future__ import annotations

import json
from pathlib import Path

from click.testing import CliRunner

from command_line.__main__ import main
from session_records import run_turn
from substrate.testing_support.responders import plain_respond_to


class Capture:
    name = "capture"
    respond = plain_respond_to

    def _reply(self, prompt: str) -> str:
        return "ok"


def test_the_command_prints_a_line_per_turn(tmp_path: Path) -> None:
    root = tmp_path / "record"
    run_turn(
        root,
        Capture(),
        "FIRST",
        0,
        session_id="s_300",
        length="normal",
        tone="neutral",
        handoff="eager",
    )
    result = CliRunner().invoke(main, ["handoff", str(root)])
    assert result.exit_code == 0, result.output
    (line,) = [json.loads(x) for x in result.stdout.splitlines() if x.startswith("{")]
    assert line == {"turn": 0, "position": "eager", "model": "capture", "calls": 0, "tools": []}
