# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The fixture that writes the two session shapes for the gates runs against a scratch home and
prints the ids of two sessions that the catalog lists."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

FIXTURE = (
    Path(__file__).resolve().parent.parent
    / "harness"
    / "shakeout"
    / "fixtures"
    / "write_session_shapes.py"
)


def test_the_fixture_writes_an_old_and_a_new_session(tmp_path: Path) -> None:
    environment = {**os.environ, "SUBSTRATE_HOME": str(tmp_path), "HOME": str(tmp_path)}
    done = subprocess.run(
        [sys.executable, str(FIXTURE)], env=environment, capture_output=True, text=True
    )
    assert done.returncode == 0, done.stderr[-600:]
    ids = json.loads(done.stdout)
    assert sorted(ids) == ["new", "old"]
    for session_id in ids.values():
        assert (tmp_path / "sessions" / session_id / "manifest.json").exists()
