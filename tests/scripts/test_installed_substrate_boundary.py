# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the app runs on the substrate installed in its environment: a program that can reach
nothing else runs a topology and a session there."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

PYTHON = Path(__file__).resolve().parents[2] / ".venv" / "bin" / "python"
PROBE = Path(__file__).with_name("installed_substrate_probe.py").resolve()


def test_installed_substrate_runs_a_public_topology_and_a_headless_session(tmp_path: Path) -> None:
    result = subprocess.run(
        [PYTHON, "-I", "-S", "-B", PROBE, tmp_path],
        cwd=tmp_path,
        env={**os.environ, "SUBSTRATE_HOME": str(tmp_path / "home")},
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stdout + result.stderr
