# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The events of a turn as a record holds them, written by hand for a reader of records."""

from __future__ import annotations

from typing import Any


def _event(seq: int, kind: str, payload: dict[str, Any]) -> dict[str, Any]:
    return {"seq": seq, "t": float(seq), "kind": kind, "payload": payload}


def user_message(seq: int, turn: int, text: str) -> dict[str, Any]:
    return _event(seq, "UserMessage", {"text": text, "turn_index": turn, "slash_source": "user"})


def model_reply(
    seq: int, turn: int, text: str, stop_reason: str = "end_turn", step: int = 0
) -> dict[str, Any]:
    payload = {
        "text": text,
        "stop_reason": stop_reason,
        "usage": {},
        "turn_index": turn,
        "step": step,
    }
    return _event(seq, "ModelReply", payload)
