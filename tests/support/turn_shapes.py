# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The same two turns recorded in the older shape and in the newer one."""

from __future__ import annotations

from support.record_frames import frame_fields

_USAGE = {"input_tokens": 9, "output_tokens": 3, "wall_ms": 40, "model": "m", "estimated": False}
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
