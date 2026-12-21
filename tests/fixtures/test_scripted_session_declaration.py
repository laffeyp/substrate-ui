# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 465 — `ci_session_topology` returns a `Topology` that declares the driver stepper, its
initial and the `driver-stepper-on-returned` Trigger.
"""

from __future__ import annotations

from typing import Any

from substrate import Ctx, Event, PerEvent, Topology, Trigger
from support.ci_session import calculator_ci_session
from topologies.session.events import Returned, UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionTriggerId

_TURNS = ("what is 2+2", "and 3+3", "/exit")


def _stepper_trigger(session: Topology) -> Trigger[Any, Any]:
    (trigger,) = [
        trigger
        for trigger in session.triggers
        if trigger.id == SessionTriggerId.DRIVER_STEPPER_ON_RETURNED
    ]
    return trigger


def test_ci_session_topology_is_a_declaration() -> None:
    topo = calculator_ci_session(turns=_TURNS)
    assert isinstance(topo, Topology)
    topo.validate()


def test_driver_stepper_pieces_are_declared() -> None:
    session = calculator_ci_session(turns=_TURNS)
    (stepper,) = [
        producer
        for producer in session.producers
        if producer.kind == SessionProducerKind.DRIVER_STEPPER
    ]
    assert stepper.deterministic is True
    assert stepper.emits == (UserMessage,)
    assert [(initial.producer.kind, initial.input) for initial in session.initial] == [
        ("session_prompt", {}),
        (SessionProducerKind.DRIVER_STEPPER, {"turn_index": 0}),
    ]
    trigger = _stepper_trigger(session)
    assert trigger.kinds == frozenset({Returned.__name__})
    assert trigger.start.kind == SessionProducerKind.DRIVER_STEPPER
    assert isinstance(trigger.firing_policy, PerEvent)
    assert session.termination_policy.name == "threshold_count(SessionEnded,1)"


def _fire(trigger: Trigger[Any, Any], kind: str, payload: dict[str, Any]) -> tuple[bool, Any]:
    event = Event(seq=1, kind=kind, schema=f"{kind}@1", producer=None, t=0.0, payload=payload)
    context: Ctx[Any] = Ctx(event, trigger.event_types[0], {}, {})
    if not trigger.when(context):
        return False, None
    return True, trigger.input(context)


def test_returned_trigger_behaves_as_the_raw_form_on_returned_and_park() -> None:
    trigger = _stepper_trigger(calculator_ci_session(turns=_TURNS))
    cases: tuple[tuple[str, dict[str, Any], tuple[bool, Any]], ...] = (
        (
            "Returned",
            {"turn_index": 0, "reason": "replied", "detail": ""},
            (True, {"turn_index": 1}),
        ),
        (
            "Returned",
            {"turn_index": 1, "reason": "replied", "detail": ""},
            (True, {"turn_index": 2}),
        ),
        ("Returned", {"turn_index": 2, "reason": "replied", "detail": ""}, (False, None)),
        (
            "Park",
            {"awaiting": "user", "turn_index": 0, "reason": "final_answer", "detail": ""},
            (True, {"turn_index": 1}),
        ),
        (
            "Park",
            {"awaiting": "user", "turn_index": 2, "reason": "final_answer", "detail": ""},
            (False, None),
        ),
    )
    for kind, payload, expected in cases:
        assert _fire(trigger, kind, payload) == expected, (kind, payload)
    first, last = {"turn_index": 0, "reason": "r"}, {"turn_index": 2, "reason": "r"}
    assert _fire(trigger, "Returned", first) == (True, {"turn_index": 1})
    assert _fire(trigger, "Returned", last) == (False, None)
