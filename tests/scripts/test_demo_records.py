# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the script of the demo records writes nothing when no folder is named."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parents[2]


def test_demo_records_need_an_explicit_directory() -> None:
    script = REPOSITORY / "scripts" / "generate" / "gen_demo_records.py"
    ended = subprocess.run(
        [sys.executable, str(script)], cwd=REPOSITORY, capture_output=True, text=True
    )
    assert ended.returncode != 0
    assert "usage: gen_demo_records.py <runs-dir>" in ended.stderr
