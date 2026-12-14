# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""External event admission and Runtime setup for a session."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import ProducerCancelled, ProducerCompleted, ProducerFailed, RunStarted, Runtime
from substrate.topologies.tool_loop.events import ToolProgress
from topologies.session.events import InterruptRequested, SessionEndRequested

SESSION_EXTERNAL: tuple[type[Any], ...] = (
    RunStarted,
    ProducerCompleted,
    ProducerFailed,
    ProducerCancelled,
    SessionEndRequested,
    InterruptRequested,
    ToolProgress,
)

SESSION_PREDICATE_BUDGET_US = 50_000


def create_runtime(record_root: Path | str) -> Runtime:
    return Runtime(record_root, persistent=True, budget_us=SESSION_PREDICATE_BUDGET_US)
