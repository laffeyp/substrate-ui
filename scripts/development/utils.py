# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Where a script that runs a topology puts its record, and how it reports the run."""

from __future__ import annotations

import tempfile
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from msgspec import Struct, convert

from substrate import RunResult, RunStatus, read_record
from substrate.event import recorded_kind

type EventLines = Mapping[type[Struct], Callable[[Any], str]]


def record_folder(given: str | None, name: str) -> Path:
    return Path(given) if given else Path(tempfile.mkdtemp()) / name


def print_report(result: RunResult, event_lines: EventLines) -> None:
    print(f"status: {result.status}")
    event_types = {recorded_kind(event_type): event_type for event_type in event_lines}
    for event in read_record(result.record_root):
        event_type = event_types.get(event["kind"])
        if event_type is not None:
            print(event_lines[event_type](convert(event["payload"], event_type)))
    print(f"\nfull replayable record: {result.record_root}")
    print("view it: uv run --project . python server.py --port 8799  →  http://127.0.0.1:8799/")


def exit_code(result: RunResult) -> int:
    return 0 if result.status == RunStatus.FINALISED else 1
