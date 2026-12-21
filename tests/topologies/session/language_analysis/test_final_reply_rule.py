# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""O-23: the language view's lanes over a record with a `wrap_up` reply, pinned. This test passes
before the rule is moved: it fixes behaviour that must not change."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from topologies.session.language_analysis import view
from topologies.session.language_analysis.lines import language_lines
from topologies.session.session_records.session_record import turn_pairings


def _envelope(seq: int, kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {"seq": seq, "t": float(seq), "kind": kind, "payload": payload}


def _message(seq: int, index: int, text: str) -> dict[str, Any]:
    return _envelope(
        seq, "UserMessage", {"text": text, "turn_index": index, "slash_source": "user"}
    )


def _reply(seq: int, index: int, text: str, stop_reason: str, step: int) -> dict[str, Any]:
    payload = {
        "text": text,
        "stop_reason": stop_reason,
        "usage": {},
        "turn_index": index,
        "step": step,
    }
    return _envelope(seq, "ModelReply", payload)


WRAP_UP_TEXT = "I will stop here and give the answer now: five."
END_TURN_TEXT = "Six is the product of two and three."

EVENTS = [
    _message(0, 0, "Please add two and three."),
    _reply(1, 0, WRAP_UP_TEXT, "wrap_up", 0),
    _reply(2, 0, "One more step.", "tool_use", 1),
    _message(3, 1, "Thanks, and now multiply them."),
    _reply(4, 1, END_TURN_TEXT, "end_turn", 0),
    _reply(5, 1, "Another step.", "tool_use", 1),
]


@pytest.fixture
def served_events(monkeypatch: pytest.MonkeyPatch) -> None:
    def read_events(_root: Path, *, resolve_blobs: bool = False) -> Iterator[dict[str, Any]]:
        return iter(EVENTS)

    monkeypatch.setattr(view, "read_record", read_events)


def test_the_model_lane_takes_the_wrap_up_reply_as_the_turns_final_reply(
    served_events: None,
) -> None:
    lanes = view.language_view(Path("record"))["lanes"]
    points = lanes["model"]["words"]["points"]
    assert [(p["seq"], p["turn"], p["value"]) for p in points] == [(1, 0, 10.0), (4, 1, 8.0)]


def test_the_user_lane_is_unchanged(served_events: None) -> None:
    lanes = view.language_view(Path("record"))["lanes"]
    points = lanes["user"]["words"]["points"]
    assert [(p["seq"], p["turn"], p["value"]) for p in points] == [(0, 0, 5.0), (3, 1, 5.0)]


def test_the_final_pairing_takes_the_wrap_up_text() -> None:
    finals = [
        line
        for line in language_lines(EVENTS)
        if line["stream"] == "relation" and line["pairing"] == "final"
    ]
    assert [line["seq"] for line in finals] == [2, 5]
    assert turn_pairings([(WRAP_UP_TEXT, "wrap_up"), ("One more step.", "tool_use")])[0][1] == (
        WRAP_UP_TEXT
    )
