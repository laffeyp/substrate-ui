# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: `TurnStateView` stays at TOOL after a tool completes or fails, while `advance` goes on to
MODEL_STEP."""

from __future__ import annotations

from typing import Any

import pytest

from substrate import PRODUCER_COMPLETED, PRODUCER_FAILED, PRODUCER_STARTED, RUN_STARTED, Event
from topologies.session.views.turn_state import INITIAL_TURN_STATE
from topologies.session.views.turn_state import Phase
from topologies.session.views.turn_state import advance
from topologies.session.views.projections import TurnStateView
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from substrate.topologies.tool_loop.events import ToolResult


def _event(kind: str, **payload: Any) -> Event:
    return Event(seq=0, kind=kind, schema="", producer=None, t=0.0, payload=payload)


def _lifecycle(kind: str, producer_kind: str) -> Event:
    return _event(kind, producer={"kind": producer_kind, "instance": "i", "parent": None})


def _tool_turn(ending: str) -> list[Event]:
    return [
        _event(RUN_STARTED),
        _event(UserMessage.__name__, turn_index=0),
        _lifecycle(PRODUCER_STARTED, SessionProducerKind.MODEL),
        _lifecycle(PRODUCER_STARTED, SessionProducerKind.TOOL),
        _event(ToolResult.__name__, step=0),
        _lifecycle(ending, SessionProducerKind.TOOL),
    ]


@pytest.mark.parametrize("ending", [PRODUCER_COMPLETED, PRODUCER_FAILED])
def test_view_folds_a_tool_turn_to_the_phase_advance_gives(ending: str) -> None:
    events = _tool_turn(ending)

    state = INITIAL_TURN_STATE
    for event in events:
        state = advance(state, event)

    view = TurnStateView()
    for event in events:
        if event.kind in view.subscription.kinds:
            view.update(event)

    assert state.phase is Phase.MODEL_STEP
    assert view.value().phase is state.phase
