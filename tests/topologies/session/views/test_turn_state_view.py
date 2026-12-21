# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `TURN_STATE` View goes on to MODEL_STEP after a tool completes or fails, as `advance` does,
because it listens to every event that moves the turn."""

from __future__ import annotations


import pytest

from substrate import PRODUCER_COMPLETED, PRODUCER_FAILED, PRODUCER_STARTED, RUN_STARTED, Event
from topologies.session.views.turn_state import INITIAL_TURN_STATE
from topologies.session.views.turn_state import Phase
from topologies.session.views.turn_state import advance
from topologies.session.views.projections import TURN_STATE
from topologies.session.events import ToolResult
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from turn_events import lifecycle_event, turn_event


def _tool_turn(ending: str) -> list[Event]:
    return [
        turn_event(RUN_STARTED),
        turn_event(UserMessage.__name__, turn_index=0),
        lifecycle_event(PRODUCER_STARTED, SessionProducerKind.MODEL),
        lifecycle_event(PRODUCER_STARTED, SessionProducerKind.TOOL),
        turn_event(ToolResult.__name__, step=0),
        lifecycle_event(ending, SessionProducerKind.TOOL),
    ]


@pytest.mark.parametrize("ending", [PRODUCER_COMPLETED, PRODUCER_FAILED])
def test_view_folds_a_tool_turn_to_the_phase_advance_gives(ending: str) -> None:
    events = _tool_turn(ending)

    state = INITIAL_TURN_STATE
    for event in events:
        state = advance(state, event)

    view = TURN_STATE.for_new_run()
    for event in events:
        if event.kind in view.kinds:
            view.update(event)

    assert state.phase is Phase.MODEL_STEP
    assert view.value().phase is state.phase
