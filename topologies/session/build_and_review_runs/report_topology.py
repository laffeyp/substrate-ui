# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`ReportTopology`, the part of a run session that writes its report when the turn returns."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from typing import Any

from substrate import Once, Producer, Topology, Trigger, read_record
from topologies.session.build_and_review_runs.report import write_report
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.events import ReportWritten
from topologies.session.events import Returned
from topologies.session.session_records.current_record import own_record
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionTriggerId


def report_writer(specification: RunSpec) -> Callable[[str], AsyncIterator[ReportWritten]]:
    async def write(reason: str) -> AsyncIterator[ReportWritten]:
        yield write_report(
            reason,
            list(read_record(own_record(), resolve_blobs=True)),
            worktree=specification.worktree,
            base=specification.base,
            expected_branch=specification.expected_branch,
        )

    return write


class ReportTopology(Topology):
    def __init__(self, specification: RunSpec) -> None:
        report: Producer[Any, Any] = Producer(
            report_writer(specification), (ReportWritten,), name=SessionProducerKind.REPORT
        )
        on_returned: Trigger[Returned, Any] = Trigger(
            on=Returned,
            start=report,
            input=lambda context: context.event.reason,
            policy=Once(),
            name=SessionTriggerId.REPORT_ON_RETURNED,
        )
        super().__init__(producers=(report,), triggers=(on_returned,))
