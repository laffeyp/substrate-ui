# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: a turn's Runtime gives a Trigger's predicate 100 microseconds and quarantines it after
three slow evaluations, so the model never takes the fourth tool result and the turn never
returns."""

from __future__ import annotations

from pathlib import Path

import pytest

from substrate import Initial, read_record
from topologies.session.turn_execution import threads
from topologies.session.turn_execution.handles import TurnHandle
from topologies.session.session_inputs.input_producer import SESSION_INPUT

from support.slow_predicate import (
    first_message,
    five_tool_steps,
    recorded_kinds,
    slow_the_tool_result_predicates,
)


def test_a_turn_with_slow_predicates_still_takes_every_tool_result_and_returns(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    slow_the_tool_result_predicates(monkeypatch)
    record_root = tmp_path / "record"
    message = first_message()
    topology = five_tool_steps("s_budget_turn", message, tmp_path)
    timed_out = False
    try:
        threads.run_on_worker(
            lambda runtime: runtime.resume_with(topology, Initial(SESSION_INPUT, message)),
            record_root,
            verb="resume",
            timeout_seconds=5.0,
            handle_out=TurnHandle(),
            on_pending_interrupt=lambda *_arguments: None,
        )
    except TimeoutError:
        timed_out = True
    kinds = recorded_kinds(list(read_record(record_root)))
    assert "substrate.PredicateQuarantined" not in kinds
    assert not timed_out
    assert kinds.count("ToolResult") == 5
    assert "Returned" in kinds
