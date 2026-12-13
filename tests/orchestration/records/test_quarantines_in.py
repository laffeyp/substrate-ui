# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Triggers the kernel quarantined inside a range of a record are named with their reason and
their seq; a range with none, a reversed range and a record that is not there name none."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from substrate import read_record
from daemon.trace import report_quarantines
from orchestration.records.quarantines import quarantines_in
from orchestration.turns import threads
from orchestration.turns.handles import TurnHandle

from support.slow_predicate import (
    first_message,
    five_tool_steps,
    slow_the_tool_result_predicates,
)


@pytest.fixture
def quarantined_record(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    slow_the_tool_result_predicates(monkeypatch)
    monkeypatch.setattr(threads, "SESSION_PREDICATE_BUDGET_US", 1)
    record_root = tmp_path / "record"
    message = first_message()
    topology = five_tool_steps("s_quarantined", message, tmp_path)
    try:
        threads.run_on_worker(
            lambda runtime: runtime.resume(topology, resume_event=message),
            record_root,
            verb="resume",
            timeout_seconds=3.0,
            handle_out=TurnHandle(),
            on_pending_interrupt=lambda *_arguments: None,
        )
    except TimeoutError:
        pass
    return record_root


def test_a_quarantine_inside_the_range_is_named_and_one_outside_is_not(
    quarantined_record: Path,
) -> None:
    envelopes = list(read_record(quarantined_record))
    recorded = [e for e in envelopes if e["kind"] == "substrate.PredicateQuarantined"]
    assert recorded
    found = quarantines_in(quarantined_record, 0, envelopes[-1]["seq"])
    assert [q.seq for q in found] == [e["seq"] for e in recorded]
    assert found[0].trigger_id == recorded[0]["payload"]["trigger_id"]
    assert found[0].reason == "budget"
    first = recorded[0]["seq"]
    assert quarantines_in(quarantined_record, 0, first - 1) == ()
    assert [q.seq for q in quarantines_in(quarantined_record, first, first)] == [first]


def test_a_reversed_range_and_a_missing_record_name_none(
    quarantined_record: Path, tmp_path: Path
) -> None:
    assert quarantines_in(quarantined_record, 5, 4) == ()
    assert quarantines_in(tmp_path / "absent", 0, 10) == ()


def test_the_server_traces_each_quarantine_with_its_session_reason_and_seq(
    quarantined_record: Path,
) -> None:
    trace = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
    before = len(trace.read_text().splitlines()) if trace.exists() else 0
    last = list(read_record(quarantined_record))[-1]["seq"]
    report_quarantines("s_quarantined", quarantined_record, 0, last)
    written = [json.loads(line) for line in trace.read_text().splitlines()[before:]]
    recorded = [
        e for e in read_record(quarantined_record) if e["kind"] == "substrate.PredicateQuarantined"
    ]
    assert [(r["name"], r["payload"]) for r in written] == [
        (
            "TRIGGER_QUARANTINED",
            {
                "session_id": "s_quarantined",
                "trigger_id": e["payload"]["trigger_id"],
                "reason": "budget",
                "seq": e["seq"],
            },
        )
        for e in recorded
    ]
