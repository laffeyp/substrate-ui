# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for every command-line driver, which writes down the folder it runs in."""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path

import pytest
import server

WRITES_ITS_FOLDER = """
import json, os, sys
with open(sys.argv[1], "a", encoding="utf-8") as folders:
    folders.write(os.getcwd() + "\\n")
print(json.dumps({"type": "result", "result": os.getcwd(), "usage": {}}))
"""


def folders_programs_ran_in(
    app: server.App, folders: Path, monkeypatch: pytest.MonkeyPatch
) -> Callable[[], set[Path]]:
    folders.touch()
    command = [sys.executable, "-c", WRITES_ITS_FOLDER, str(folders)]
    monkeypatch.setattr(app.cli_versions, "command", lambda name, version=None: list(command))
    return lambda: {Path(line) for line in folders.read_text(encoding="utf-8").splitlines()}
