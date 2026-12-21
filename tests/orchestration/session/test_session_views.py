# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each View of the session keeps its name, its flag, the events it listens to, and the value it
gives after each event of two committed records, which stand for earlier versions and are not
written again. A value is pinned by the hash of its JSON after every event."""

from __future__ import annotations

import hashlib
from pathlib import Path

import msgspec
import pytest

from substrate import (
    PRODUCER_COMPLETED,
    PRODUCER_FAILED,
    PRODUCER_STARTED,
    RUN_STARTED,
    Event,
    read_record,
)
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.views.projections import SESSION_VIEWS
from topologies.session.views.projections import SessionViewName

ROOT = Path(__file__).resolve().parents[3]
SCRIPTED = ROOT / "harness/fixtures/golden_master/records/scripted-session/record"
PARKED = ROOT / "tests/orchestration/fixtures/parked_session.record"
VIEWS = {view.name: view for view in SESSION_VIEWS}

KINDS = {
    "results": {"ToolResult"},
    "user_turns": {"UserMessage"},
    "user_messages": {"UserMessage"},
    "returned_turns": {"Returned"},
    "fragment_cohort": {"PromptFragment", "PromptComposed"},
    "session_settings": {"SessionStarted", "PromptFragment", "SessionChanged"},
    "turn_history": TURN_EVENT_KINDS | {"PromptComposed"},
    "turn_state": {
        RUN_STARTED,
        PRODUCER_STARTED,
        PRODUCER_COMPLETED,
        PRODUCER_FAILED,
        "UserMessage",
        "ModelReply",
        "ToolResult",
        "Returned",
        "SessionEnded",
    },
}

SCRIPTED_VALUES = {
    "results": "af7998a786cf",
    "user_turns": "a754242a0041",
    "user_messages": "62f047443b46",
    "returned_turns": "c2de14f89365",
    "fragment_cohort": "94cbcce8e528",
    "session_settings": "c38165c1921d",
    "turn_history": "c23489b4d6c8",
    "turn_state": "be9ffcf2d453",
}
PARKED_VALUES = {
    "results": "80f1fc7c3bd1",
    "user_turns": "c37121f29806",
    "user_messages": "b60d5abd9f34",
    "returned_turns": "9661192ffc6c",
    "fragment_cohort": "10c6c1884fb1",
    "session_settings": "b02172cb1f4f",
    "turn_history": "3859582e8e2b",
    "turn_state": "01c0211f17f8",
}


def _values_after_each_event(name: str, record: Path) -> str:
    view = VIEWS[name].for_new_run()
    values = hashlib.sha256()
    for event in msgspec.convert(list(read_record(record, resolve_blobs=True)), list[Event]):
        if event.kind in view.kinds:
            view.update(event)
        values.update(msgspec.json.encode(view.value(), order="deterministic"))
    return values.hexdigest()[:12]


def test_the_session_declares_its_eight_views_in_order() -> None:
    assert [view.name for view in SESSION_VIEWS] == [name.value for name in SessionViewName]
    assert all(view.deterministic for view in SESSION_VIEWS)


@pytest.mark.parametrize("name", KINDS)
def test_a_view_listens_to_the_events_it_listened_to(name: str) -> None:
    assert VIEWS[name].kinds == KINDS[name]
    assert VIEWS[name].producers == frozenset()


@pytest.mark.parametrize(
    ("record", "values"), [(SCRIPTED, SCRIPTED_VALUES), (PARKED, PARKED_VALUES)]
)
@pytest.mark.parametrize("name", KINDS)
def test_a_view_gives_the_values_it_gave(name: str, record: Path, values: dict[str, str]) -> None:
    assert _values_after_each_event(name, record) == values[name]


@pytest.mark.parametrize("name", KINDS)
def test_a_value_already_read_does_not_change_with_the_next_event(name: str) -> None:
    view = VIEWS[name].for_new_run()
    read: list[tuple[object, bytes]] = []
    for event in msgspec.convert(list(read_record(SCRIPTED, resolve_blobs=True)), list[Event]):
        if event.kind in view.kinds:
            view.update(event)
            value = view.value()
            read.append((value, msgspec.json.encode(value)))
    assert read
    assert all(msgspec.json.encode(value) == as_read for value, as_read in read)
