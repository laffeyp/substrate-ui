# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A stand-in for an application's runs: it answers what a test gives it and keeps each call."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from topologies.session.session_tools.run_topology import RunReportView, StartedRunView


class Started:
    def __init__(self, run_id: str, record_root: Path, status: str) -> None:
        self.run_id = run_id
        self.record_root = record_root
        self.status = status


class StubRuns:
    def __init__(
        self, started: StartedRunView | None = None, report: RunReportView | None = None
    ) -> None:
        self.calls: list[tuple[str, tuple[object, ...]]] = []
        self._started = started
        self._report = report

    def is_composite(self, name: str) -> bool:
        return False

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        *,
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> StartedRunView:
        self.calls.append(("start", (name, inputs, await_completion, timeout_seconds)))
        assert self._started is not None, "the test gave no started run"
        return self._started

    def start_composite(self, name: str, inputs: dict[str, Any]) -> object:
        raise AssertionError("no composite here")

    def status(self, run_id: str) -> RunReportView:
        self.calls.append(("status", (run_id,)))
        assert self._report is not None, "the test gave no report"
        return self._report
