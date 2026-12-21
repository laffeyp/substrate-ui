# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reads what the server has written to its trace since a test took a mark."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from signals_gen import Signal

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"


def trace_mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def trace_records(mark: int) -> list[dict[str, Any]]:
    if not TRACE.exists():
        return []
    return [json.loads(line) for line in TRACE.read_text().splitlines()[mark:]]


def traced_refusals(mark: int) -> list[tuple[str, int]]:
    return [
        (record["payload"]["area"], record["payload"]["status"])
        for record in trace_records(mark)
        if record["name"] == Signal.API_REFUSED
    ]
