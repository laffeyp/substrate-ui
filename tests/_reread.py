# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the four re-read endpoints answer today (sprint 654; connection refactor stage 1).

The pane re-reads four things from the daemon after frames arrive: `GET /api/session/<id>/tasks`,
`/runs`, `/children` and `/language` (`web/controller/run_controller.ts` `refreshTasks`,
`refreshRuns`, `refreshChildren`, `loadLanguage`). Stage 7 replaces each re-read with a fold the
window host keeps over the pane's frames, and proves the fold equal to the endpoint's answer. This
file states each answer as `server.py` gives it now, so a fold that differs fails against a
reference, not against a memory.

The records are written here, by the server's own routes and the kernel's writer: a deterministic
session whose script starts three background commands, two delegate children and a build, then a
second turn that lets the session hear of the command and the build that ended. Nothing is copied
from a machine. Where a value is the machine's (a pid, a wall-clock time, a path under the state
root) the test pins its relation to the record instead of its digits: the pid is the one the
`ToolResult` holds, the path is the state root's `bash/<sha1 of the session id>/<task id>.out`, a
line's `t` is its frame's `t`.

What the answers hold, and from what:
- tasks: the daemon's `TaskTable`, in start order, one row per background command of the session.
  The record holds the start (a `ToolResult` with the task id and pid) and the end
  (`BackgroundTaskEnded`); a task that still runs has no end frame, and its runtime is read from the
  clock.
- runs: the daemon's `RunTable`, in start order; the record holds `TopologyRunStarted` and, once the
  session's next model step has run, `TopologyRunEnded`. A run's `running` and `outcome` are the
  table's.
- children: the registry's manifests whose parent is the session, oldest first; the record holds
  each child's `session_id` in the `ToolResult` of its `delegate` call.
- language: the kernel's `language_view` over the record, whole.

Each answer's refusals are pinned with the server's trace (API_REFUSED, its area and status).
"""

from __future__ import annotations

import json
import os
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import server
from signals_gen import Signal
from substrate_boundary import api


TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"


def wait_for(condition: Callable[[], bool], what: str, seconds: float = 30.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


def trace_mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def traced_refusals(mark: int) -> list[tuple[str, int]]:
    """Each API_REFUSED since `mark` as (area, status). Its `cause` (handler and line) is not
    pinned."""
    if not TRACE.exists():
        return []
    records = [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]
    return [
        (r["payload"]["area"], r["payload"]["status"])
        for r in records
        if r["name"] == Signal.API_REFUSED
    ]


def record_frames(record_root: str | Path) -> list[dict[str, Any]]:
    return list(api.read_record(Path(record_root), resolve_blobs=True))


def frames_of_kind(frames: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [f for f in frames if f["kind"] == kind]


# ---------------------------------------------------------------- the busy session

# Turn 0 runs this script: a command that exits, two that keep running, two delegate children, a
# build.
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
    """One served console and one session after two turns."""

    app: server.App
    base: str
    sid: str
    record_root: Path
    frames: list[dict[str, Any]]
    tasks_started: list[
        dict[str, Any]
    ]  # the `output` of each background `bash` ToolResult, in order

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"
