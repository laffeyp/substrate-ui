# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K260: kernel readers of session records read the old shape and the v0.3 shape alike.

Old (v0.2): a turn ends `ModelReply(text) → FinalAnswer(text) → Park`, a tool call writes no
ModelReply. New (vocabulary § K): one `ModelReply` per model call with a `stop_reason`, and
`Returned` ends the turn. The same two turns, written both ways, must render the same transcript
and yield the same replies.
"""

from __future__ import annotations


from topologies.session.prompt_assembly import model_prompt as t
from topologies.session.events import TURN_END_KINDS
from topologies.session.session_records.session_record import turn_replies
from support.record_frames import frame_fields


OLD = [
    frame_fields(
        10, "UserMessage", text="add 2 and 3", turn_index=0, assembled_prompt="add 2 and 3"
    ),
    frame_fields(11, "ToolCall", call_id="c0", tool="add", args=[2, 3], step=0),
    frame_fields(12, "ToolResult", call_id="c0", tool="add", output=5, step=0, ok=True, error=""),
    frame_fields(13, "ModelReply", text="It is 5.", model_usage={}, turn_index=0),
    frame_fields(14, "FinalAnswer", text="It is 5.", steps=1),
    frame_fields(
        15, "Park", awaiting="UserMessage", turn_index=0, reason="final_answer", detail=""
    ),
    frame_fields(16, "UserMessage", text="thanks", turn_index=1, assembled_prompt="thanks"),
    frame_fields(17, "ModelReply", text="Any time.", model_usage={}, turn_index=1),
    frame_fields(18, "FinalAnswer", text="Any time.", steps=0),
    frame_fields(
        19, "Park", awaiting="UserMessage", turn_index=1, reason="final_answer", detail=""
    ),
]

_USAGE = {"input_tokens": 9, "output_tokens": 3, "wall_ms": 40, "model": "m", "estimated": False}
NEW = [
    frame_fields(10, "UserMessage", text="add 2 and 3", turn_index=0),
    frame_fields(
        11, "ModelReply", text="", stop_reason="tool_use", usage=_USAGE, turn_index=0, step=0
    ),
    frame_fields(12, "ToolCall", call_id="c0", tool="add", args=[2, 3], step=0),
    frame_fields(13, "ToolResult", call_id="c0", tool="add", output=5, step=0, ok=True, error=""),
    frame_fields(
        14,
        "ModelReply",
        text="It is 5.",
        stop_reason="end_turn",
        usage=_USAGE,
        turn_index=0,
        step=1,
    ),
    frame_fields(15, "Returned", turn_index=0, reason="replied", detail=""),
    frame_fields(16, "UserMessage", text="thanks", turn_index=1),
    frame_fields(
        17,
        "ModelReply",
        text="Any time.",
        stop_reason="end_turn",
        usage=_USAGE,
        turn_index=1,
        step=0,
    ),
    frame_fields(18, "Returned", turn_index=1, reason="replied", detail=""),
]


def test_both_shapes_render_the_same_transcript() -> None:
    old = "\n".join(["SEED", *t.render_turns(t.group_by_turn(OLD))])
    new = "\n".join(["SEED", *t.render_turns(t.group_by_turn(NEW))])
    assert old == new, (old, new)
    assert old.count("It is 5.") == 1 and old.count("Any time.") == 1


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
