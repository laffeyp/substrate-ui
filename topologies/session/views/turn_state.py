# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session turn machine as a value: `Phase`, `TurnState` and the pure `advance` reducer.

`advance(state, event)` folds a session's event stream into the phase its Triggers gate on. It does
no I/O, so the machine tests as a table and replays over a committed record. `Phase` and `TurnState`
name nothing on the wire: no Producer emits them and no record carries them.
"""

from __future__ import annotations

from collections.abc import Callable
from enum import Enum, auto
from typing import TYPE_CHECKING, Any

from msgspec import Struct
from msgspec.structs import replace

from substrate import PRODUCER_COMPLETED, PRODUCER_FAILED, PRODUCER_STARTED, RUN_STARTED
from topologies.session.events import ModelReply
from topologies.session.events import Returned
from topologies.session.events import SessionEnded
from topologies.session.events import ToolResult
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind

if TYPE_CHECKING:
    from substrate import Event


class Phase(Enum):
    TURN_OPEN = auto()
    SESSION_PROMPT = auto()
    SKILL_FRAGMENT = auto()
    MODEL_STEP = auto()
    TOOL = auto()
    LANGUAGE = auto()
    RETURN = auto()
    END = auto()


class TurnState(Struct, frozen=True):
    phase: Phase
    turn_index: int = 0
    step: int = 0


INITIAL_TURN_STATE = TurnState(phase=Phase.SESSION_PROMPT)


_PHASE_BY_PRODUCER: dict[str, Phase] = {
    SessionProducerKind.SESSION_PROMPT: Phase.SESSION_PROMPT,
    SessionProducerKind.SKILL_FRAGMENT: Phase.SKILL_FRAGMENT,
    SessionProducerKind.MODEL: Phase.MODEL_STEP,
    SessionProducerKind.TOOL: Phase.TOOL,
    SessionProducerKind.LANGUAGE: Phase.LANGUAGE,
    SessionProducerKind.RETURN: Phase.RETURN,
    SessionProducerKind.SESSION_END: Phase.END,
}


def _subject_kind(payload: dict[str, Any]) -> str:
    producer = payload.get("producer")
    return str(producer.get("kind", "")) if isinstance(producer, dict) else ""


def _start_the_session(_state: TurnState, _payload: dict[str, Any]) -> TurnState:
    return INITIAL_TURN_STATE


def _open_the_turn(state: TurnState, payload: dict[str, Any]) -> TurnState:
    return TurnState(Phase.TURN_OPEN, int(payload.get("turn_index", state.turn_index)))


def _enter_the_producers_phase(state: TurnState, payload: dict[str, Any]) -> TurnState:
    return replace(state, phase=_PHASE_BY_PRODUCER.get(_subject_kind(payload), state.phase))


def _leave_the_tool(state: TurnState, payload: dict[str, Any]) -> TurnState:
    if state.phase is Phase.TOOL and _subject_kind(payload) == SessionProducerKind.TOOL:
        return replace(state, phase=Phase.MODEL_STEP)
    return state


def _note_the_replys_place(state: TurnState, payload: dict[str, Any]) -> TurnState:
    return replace(
        state,
        turn_index=int(payload.get("turn_index", state.turn_index)),
        step=int(payload.get("step", state.step)),
    )


def _note_the_results_step(state: TurnState, payload: dict[str, Any]) -> TurnState:
    return replace(state, step=int(payload.get("step", state.step)))


def _return_the_turn(state: TurnState, _payload: dict[str, Any]) -> TurnState:
    return replace(state, phase=Phase.RETURN)


def _end_the_session(state: TurnState, _payload: dict[str, Any]) -> TurnState:
    return replace(state, phase=Phase.END)


_STEP_BY_KIND: dict[str, Callable[[TurnState, dict[str, Any]], TurnState]] = {
    RUN_STARTED: _start_the_session,
    UserMessage.__name__: _open_the_turn,
    PRODUCER_STARTED: _enter_the_producers_phase,
    PRODUCER_COMPLETED: _leave_the_tool,
    PRODUCER_FAILED: _leave_the_tool,
    ModelReply.__name__: _note_the_replys_place,
    ToolResult.__name__: _note_the_results_step,
    Returned.__name__: _return_the_turn,
    SessionEnded.__name__: _end_the_session,
}


def advance(state: TurnState, event: Event) -> TurnState:
    step = _STEP_BY_KIND.get(event.kind)
    if step is None:
        return state
    return step(state, event.payload if isinstance(event.payload, dict) else {})
