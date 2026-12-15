# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: a held run's Runtime gives a Trigger's predicate 100 microseconds and quarantines it
after three slow evaluations, so the run stays running and does nothing."""

from __future__ import annotations

from pathlib import Path

import pytest

from substrate import read_record
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_table import RunTable

from support.slow_predicate import (
    first_message,
    five_tool_steps,
    recorded_kinds,
    slow_the_tool_result_predicates,
)


def test_a_held_run_with_slow_predicates_takes_every_tool_result_and_ends(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow_the_tool_result_predicates(monkeypatch)
    record_root = tmp_path / "record"
    table = RunTable()
    held = table.start(
        ParentLink("owner"),
        "run_budget",
        "build",
        [],
        five_tool_steps("s_budget_run", first_message(), tmp_path),
        record_root,
    )
    ended = held.done.wait(5.0)
    table.stop(ParentLink("owner"), "run_budget")
    kinds = recorded_kinds(list(read_record(record_root)))
    assert "substrate.PredicateQuarantined" not in kinds
    assert ended
    assert kinds.count("ToolResult") == 5
