# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session with background commands, two delegated children and a build, and the reading of its
record."""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import server
from substrate import read_record


def wait_for(condition: Callable[[], bool], what: str, seconds: float = 30.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


def record_frames(record_root: str | Path) -> list[dict[str, Any]]:
    return list(read_record(Path(record_root), resolve_blobs=True))


SCRIPT: list[list[Any]] = [
    ["bash", ["echo hi", 120, True]],
    ["bash", ["sleep 600", 120, True]],
    ["bash", ["sleep 601", 120, True]],
    ["delegate", ["first child"]],
    ["delegate", ["second child"]],
    ["build", ["change a.py"]],
]


@dataclass
class Busy:
    app: server.App
    base: str
    sid: str
    record_root: Path
    frames: list[dict[str, Any]]
    tasks_started: list[dict[str, Any]]

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"
