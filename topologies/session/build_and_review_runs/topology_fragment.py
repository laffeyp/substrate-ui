# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any
from substrate import Fragment, Once, Producer, Trigger, read_record
from topologies.session.events import ReportWritten
from topologies.session.events import Returned
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.build_and_review_runs.report import write_report


def compose_run(spec: RunSpec, *, own_record: Callable[[], Path]) -> Fragment:

    async def _report(inp: Any) -> AsyncIterator[ReportWritten]:
        events = list(read_record(own_record(), resolve_blobs=True))
        yield write_report(
            str(inp["reason"]),
            events,
            worktree=spec.worktree,
            base=spec.base,
            expected_branch=spec.expected_branch,
        )

    report: Producer[Any, Any] = Producer(_report, (ReportWritten,), deterministic=False)
    on_returned: Trigger[Returned, Any] = Trigger(
        on=Returned,
        start=report,
        input=lambda c: {"reason": c.event.reason},
        policy=Once(),
    )
    return Fragment(producers=(report,), triggers=(on_returned,))
