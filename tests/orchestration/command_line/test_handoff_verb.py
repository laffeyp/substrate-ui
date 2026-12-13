# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `handoff` verb prints one line of topology calls for each turn of a session record."""

from __future__ import annotations

import json
from pathlib import Path

from click.testing import CliRunner

from _serving import call
from command_line.__main__ import main
from served_daemon import served_daemon


def test_the_command_prints_a_line_per_turn(tmp_path: Path) -> None:
    with served_daemon(tmp_path / "sessions") as (app, base):
        status, made = call(
            "POST",
            f"{base}/api/session",
            {"driver": "deterministic", "workspace": str(tmp_path), "handoff": "eager"},
        )
        assert status == 200, made
        session_id = made["session_id"]
        status, body = call(
            "POST", f"{base}/api/session/{session_id}/turn", {"text": "FIRST"}, timeout=120
        )
        assert status == 200, body
        root = app.registry.get(session_id).record_root
    result = CliRunner().invoke(main, ["handoff", str(root)])
    assert result.exit_code == 0, result.output
    (line,) = [json.loads(x) for x in result.stdout.splitlines() if x.startswith("{")]
    assert line == {
        "turn": 0,
        "position": "eager",
        "model": "deterministic",
        "calls": 0,
        "tools": [],
    }
