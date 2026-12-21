# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The seam a test uses to plant a fault where a turn's worker thread is about to start."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import pytest

from topologies.session.turn_execution import threads


def plant_before_worker(monkeypatch: pytest.MonkeyPatch, action: Callable[[], object]) -> None:
    run_on_worker = threads.run_on_worker

    def run_after_action(*arguments: object, **keywords: object) -> Any:
        action()
        return run_on_worker(*arguments, **keywords)

    monkeypatch.setattr(threads, "run_on_worker", run_after_action)
