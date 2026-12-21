# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the states of a turn: folded over the committed records they agree with what each Trigger
asks for, and a table holds every step from one to the next."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import msgspec
import pytest

from substrate import (
    Event,
    PRODUCER_CANCELLED,
    PRODUCER_COMPLETED,
    PRODUCER_FAILED,
    PRODUCER_STARTED,
    RUN_STARTED,
    read_record,
)
from topologies.session.views.turn_state import INITIAL_TURN_STATE
from topologies.session.views.turn_state import Phase
from topologies.session.views.turn_state import TurnState
from topologies.session.views.turn_state import advance
from topologies.session.events import ModelReply
from topologies.session.events import Returned
from topologies.session.events import SessionEnded
from topologies.session.events import ToolCall
from turn_events import lifecycle_event, turn_event
from topologies.session.events import ToolResult
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind

_FIXTURES = Path(__file__).resolve().parents[3] / "fixtures"
_COMMITTED_RECORDS: dict[str, Path] = {
    "parked_session": _FIXTURES / "parked_session.record",
    "ci_mode": _FIXTURES / "records" / "session" / "ci_mode.record",
}

_LIFECYCLE_END = (PRODUCER_COMPLETED, PRODUCER_FAILED, PRODUCER_CANCELLED)

_TRIGGER_INPUT_KINDS = frozenset(
    {
        RUN_STARTED,
        UserMessage.__name__,
        ModelReply.__name__,
        ToolCall.__name__,
        ToolResult.__name__,
        PRODUCER_COMPLETED,
        PRODUCER_FAILED,
        PRODUCER_CANCELLED,
    }
)

_TURN_PHASE_FACTORIES = frozenset(
    {
        SessionProducerKind.SESSION_PROMPT,
        SessionProducerKind.SKILL_FRAGMENT,
        SessionProducerKind.MODEL,
        SessionProducerKind.TOOL,
        SessionProducerKind.LANGUAGE,
        SessionProducerKind.RETURN,
        SessionProducerKind.SESSION_END,
    }
)

_EXPECTED_PHASE: dict[tuple[str, str, str | None], Phase] = {
    (SessionProducerKind.MODEL, UserMessage.__name__, None): Phase.TURN_OPEN,
    (
        SessionProducerKind.MODEL,
        PRODUCER_COMPLETED,
        SessionProducerKind.SESSION_PROMPT,
    ): Phase.SESSION_PROMPT,
    (
        SessionProducerKind.MODEL,
        PRODUCER_FAILED,
        SessionProducerKind.SESSION_PROMPT,
    ): Phase.SESSION_PROMPT,
    (
        SessionProducerKind.MODEL,
        PRODUCER_COMPLETED,
        SessionProducerKind.SKILL_FRAGMENT,
    ): Phase.SKILL_FRAGMENT,
    (
        SessionProducerKind.MODEL,
        PRODUCER_FAILED,
        SessionProducerKind.SKILL_FRAGMENT,
    ): Phase.SKILL_FRAGMENT,
    (SessionProducerKind.MODEL, ToolResult.__name__, None): Phase.TOOL,
    (SessionProducerKind.RETURN, ModelReply.__name__, None): Phase.MODEL_STEP,
    (SessionProducerKind.RETURN, PRODUCER_COMPLETED, SessionProducerKind.LANGUAGE): Phase.LANGUAGE,
    (SessionProducerKind.RETURN, PRODUCER_FAILED, SessionProducerKind.LANGUAGE): Phase.LANGUAGE,
    (SessionProducerKind.RETURN, PRODUCER_FAILED, SessionProducerKind.MODEL): Phase.MODEL_STEP,
    (SessionProducerKind.RETURN, PRODUCER_CANCELLED, SessionProducerKind.MODEL): Phase.MODEL_STEP,
    (SessionProducerKind.RETURN, PRODUCER_CANCELLED, SessionProducerKind.TOOL): Phase.TOOL,
    (SessionProducerKind.SESSION_PROMPT, UserMessage.__name__, None): Phase.TURN_OPEN,
    (SessionProducerKind.SKILL_FRAGMENT, UserMessage.__name__, None): Phase.TURN_OPEN,
    (SessionProducerKind.SKILL_FRAGMENT, PRODUCER_COMPLETED, SessionProducerKind.SESSION_PROMPT): (
        Phase.SESSION_PROMPT
    ),
    (SessionProducerKind.SKILL_FRAGMENT, PRODUCER_FAILED, SessionProducerKind.SESSION_PROMPT): (
        Phase.SESSION_PROMPT
    ),
    (SessionProducerKind.TOOL, ToolCall.__name__, None): Phase.MODEL_STEP,
    (SessionProducerKind.LANGUAGE, ModelReply.__name__, None): Phase.MODEL_STEP,
    (SessionProducerKind.SESSION_END, UserMessage.__name__, None): Phase.TURN_OPEN,
}


def _subject(payload: dict[str, Any]) -> str | None:
    ref = payload.get("producer") if isinstance(payload, dict) else None
    return ref.get("kind") if isinstance(ref, dict) else None


def _envelopes(root: Path) -> list[dict[str, Any]]:
    assert root.exists(), f"committed record missing at {root}"
    envs = list(read_record(root))
    assert envs, f"committed record is empty at {root}"
    return envs


@pytest.mark.parametrize("name", sorted(_COMMITTED_RECORDS))
def test_advance_agrees_with_predicates_over_committed_record(name: str) -> None:
    envs = _envelopes(_COMMITTED_RECORDS[name])

    state = INITIAL_TURN_STATE
    phase_after_seq: dict[int, TurnState] = {}
    last_input: dict[str, Any] | None = None
    user_turns = 0
    returned = 0
    firings_checked = 0

    for env in envs:
        kind = env["kind"]
        payload = env.get("payload") or {}
        state = advance(state, msgspec.convert(env, Event))
        phase_after_seq[int(env["seq"])] = state

        if kind == UserMessage.__name__:
            user_turns += 1
        elif kind == Returned.__name__:
            returned += 1

        if kind == PRODUCER_STARTED and _subject(payload) == SessionProducerKind.SESSION_STARTED:
            assert state.phase is Phase.SESSION_PROMPT

        if kind == "substrate.TriggerFired":
            factory = str(payload.get("factory", ""))
            if factory in _TURN_PHASE_FACTORIES and payload.get("firing_key") != "__initial__":
                assert last_input is not None, f"{name}: TriggerFired {factory} with no prior input"
                in_kind = last_input["kind"]
                in_payload = last_input.get("payload") or {}
                subject = _subject(in_payload) if in_kind in _LIFECYCLE_END else None
                key = (factory, in_kind, subject)
                expected = _EXPECTED_PHASE.get(key)
                assert expected is not None, (
                    f"{name}: a {factory} Trigger fired on an input the predicate map does not "
                    f"cover: {key}. advance cannot be shown to reproduce it — divergence, do not "
                    f"weaken the test."
                )
                got = phase_after_seq[int(last_input["seq"])].phase
                assert got is expected, (
                    f"{name}: at seq {last_input['seq']} ({in_kind}), the {factory} Trigger gates "
                    f"on {expected.name} but advance gives {got.name}"
                )
                firings_checked += 1

        if kind in _TRIGGER_INPUT_KINDS:
            last_input = env

    assert firings_checked >= 2, f"{name}: too few turn-phase firings checked ({firings_checked})"

    assert returned <= user_turns


def test_parked_record_folds_to_return_and_ci_mode_to_end() -> None:
    parked = INITIAL_TURN_STATE
    for env in _envelopes(_COMMITTED_RECORDS["parked_session"]):
        parked = advance(parked, msgspec.convert(env, Event))
    assert parked.phase is Phase.RETURN
    assert parked.turn_index == 0

    ci = INITIAL_TURN_STATE
    for env in _envelopes(_COMMITTED_RECORDS["ci_mode"]):
        ci = advance(ci, msgspec.convert(env, Event))
    assert ci.phase is Phase.END
    assert ci.turn_index == 2


def test_step_and_turn_index_track_the_record() -> None:
    for name, root in _COMMITTED_RECORDS.items():
        state = INITIAL_TURN_STATE
        for env in _envelopes(root):
            state = advance(state, msgspec.convert(env, Event))
            if env["kind"] == ModelReply.__name__:
                pl = env["payload"]
                assert state.step == int(pl["step"]), name
                assert state.turn_index == int(pl["turn_index"]), name


def test_advance_transition_table() -> None:
    ret = TurnState(Phase.RETURN, turn_index=3, step=5)
    model = TurnState(Phase.MODEL_STEP, turn_index=4, step=1)
    tool = TurnState(Phase.TOOL, turn_index=4, step=1)

    cases: list[tuple[TurnState, Event, Phase]] = [
        (TurnState(Phase.END, 9, 9), turn_event(RUN_STARTED), Phase.SESSION_PROMPT),
        (ret, turn_event(UserMessage.__name__, turn_index=4), Phase.TURN_OPEN),
        (
            TurnState(Phase.TURN_OPEN),
            lifecycle_event(PRODUCER_STARTED, SessionProducerKind.SESSION_PROMPT),
            Phase.SESSION_PROMPT,
        ),
        (
            TurnState(Phase.TURN_OPEN),
            lifecycle_event(PRODUCER_STARTED, SessionProducerKind.SKILL_FRAGMENT),
            Phase.SKILL_FRAGMENT,
        ),
        (
            TurnState(Phase.TURN_OPEN),
            lifecycle_event(PRODUCER_STARTED, SessionProducerKind.MODEL),
            Phase.MODEL_STEP,
        ),
        (model, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.TOOL), Phase.TOOL),
        (tool, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.MODEL), Phase.MODEL_STEP),
        (model, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.LANGUAGE), Phase.LANGUAGE),
        (model, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.RETURN), Phase.RETURN),
        (model, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.SESSION_END), Phase.END),
        (
            model,
            lifecycle_event(PRODUCER_STARTED, SessionProducerKind.SESSION_STARTED),
            Phase.MODEL_STEP,
        ),
        (model, lifecycle_event(PRODUCER_STARTED, "driver_stepper"), Phase.MODEL_STEP),
        (model, lifecycle_event(PRODUCER_STARTED, "interrupt_fragment"), Phase.MODEL_STEP),
        (
            TurnState(Phase.SESSION_PROMPT),
            lifecycle_event(PRODUCER_COMPLETED, SessionProducerKind.SESSION_PROMPT),
            Phase.SESSION_PROMPT,
        ),
        (model, lifecycle_event(PRODUCER_FAILED, SessionProducerKind.MODEL), Phase.MODEL_STEP),
        (tool, lifecycle_event(PRODUCER_COMPLETED, SessionProducerKind.TOOL), Phase.MODEL_STEP),
        (tool, lifecycle_event(PRODUCER_FAILED, SessionProducerKind.TOOL), Phase.MODEL_STEP),
        (tool, lifecycle_event(PRODUCER_CANCELLED, SessionProducerKind.TOOL), Phase.TOOL),
        (model, turn_event(Returned.__name__, turn_index=4, reason="replied"), Phase.RETURN),
        (model, turn_event(SessionEnded.__name__, reason="user_exit", total_turns=5), Phase.END),
        (model, turn_event(ToolCall.__name__, tool="read", step=1), Phase.MODEL_STEP),
        (model, turn_event("PromptComposed", text="x"), Phase.MODEL_STEP),
    ]
    for state, event, expected in cases:
        assert advance(state, event).phase is expected, (event.kind, expected.name)


def test_advance_folds_the_harness_mcp_turn_to_model_step() -> None:
    state = TurnState(Phase.TURN_OPEN, turn_index=0, step=0)

    state = advance(state, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.MODEL))
    assert state.phase is Phase.MODEL_STEP
    state = advance(
        state, turn_event(ToolCall.__name__, tool="read_file", args=["a.txt"], step=0, origin="mcp")
    )
    assert state.phase is Phase.MODEL_STEP
    state = advance(state, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.TOOL))
    assert state.phase is Phase.TOOL
    state = advance(
        state, turn_event(ToolResult.__name__, step=0, origin="mcp", ok=False, error="no such file")
    )
    assert state.phase is Phase.TOOL
    state = advance(state, lifecycle_event(PRODUCER_COMPLETED, SessionProducerKind.TOOL))
    assert state.phase is Phase.MODEL_STEP
    state = advance(
        state,
        turn_event(ModelReply.__name__, text="done", stop_reason="end_turn", turn_index=0, step=0),
    )
    assert state.phase is Phase.MODEL_STEP
    state = advance(state, lifecycle_event(PRODUCER_COMPLETED, SessionProducerKind.MODEL))
    assert state.phase is Phase.MODEL_STEP
    state = advance(state, lifecycle_event(PRODUCER_STARTED, SessionProducerKind.RETURN))
    assert state.phase is Phase.RETURN


def test_advance_tracks_step_and_turn_index_in_the_table() -> None:
    model = TurnState(Phase.MODEL_STEP, turn_index=2, step=0)
    assert (
        advance(
            model, turn_event(ModelReply.__name__, step=3, turn_index=2, stop_reason="tool_use")
        ).step
        == 3
    )
    assert advance(TurnState(Phase.TOOL, 2, 0), turn_event(ToolResult.__name__, step=2)).step == 2
    opened = advance(TurnState(Phase.RETURN, 2, 7), turn_event(UserMessage.__name__, turn_index=3))
    assert (opened.turn_index, opened.step) == (3, 0)


def test_advance_is_pure_and_state_is_frozen() -> None:
    state = TurnState(Phase.MODEL_STEP, turn_index=1, step=1)
    event = lifecycle_event(PRODUCER_STARTED, SessionProducerKind.TOOL)
    assert advance(state, event) == advance(state, event)
    assert state == TurnState(Phase.MODEL_STEP, turn_index=1, step=1)
    with pytest.raises(AttributeError):
        state.step = 9  # type: ignore[misc]


def test_initial_state_opens_in_session_prompt() -> None:
    assert INITIAL_TURN_STATE.phase is Phase.SESSION_PROMPT
    assert (INITIAL_TURN_STATE.turn_index, INITIAL_TURN_STATE.step) == (0, 0)
