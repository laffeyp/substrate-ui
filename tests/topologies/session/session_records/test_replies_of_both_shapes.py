# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the older and the newer way of recording a turn give the same replies."""

from __future__ import annotations

from topologies.session.events import TURN_END_KINDS
from topologies.session.session_records.session_record import turn_replies
from support.record_frames import frame_fields
from support.turn_shapes import NEW
from support.turn_shapes import OLD


def test_both_shapes_yield_the_same_replies() -> None:
    assert [text for _seq, text in turn_replies(OLD)] == ["It is 5.", "Any time."]
    assert [text for _seq, text in turn_replies(NEW)] == ["It is 5.", "Any time."]


def test_a_bail_answer_that_differs_from_the_reply_is_the_turns_reply() -> None:
    bail = [
        frame_fields(1, "UserMessage", text="go", turn_index=0),
        frame_fields(2, "FinalAnswer", text="stopped: tool failed", steps=3),
        frame_fields(3, "Park", awaiting="UserMessage", turn_index=0, reason="final_answer"),
    ]
    assert [text for _seq, text in turn_replies(bail)] == ["stopped: tool failed"]


def test_both_turn_end_kinds_count() -> None:
    assert {"Returned", "Park"} <= TURN_END_KINDS
