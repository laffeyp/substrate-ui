# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the count of topology calls for each turn, with the position of the handoff setting."""

from __future__ import annotations

from typing import Any

from topologies.session.session_records.handoff_measure import handoff_calls


def _ev(kind: str, **payload: object) -> dict[str, Any]:
    return {"kind": kind, "payload": payload}


def test_topology_calls_are_counted_per_turn_with_the_position() -> None:
    events = [
        _ev("SessionStarted", handoff="rare", driver_model="m1"),
        _ev("UserMessage", turn_index=0),
        _ev("ToolCall", tool="read_file"),
        _ev("UserMessage", turn_index=1),
        _ev("SessionChanged", field="handoff", old="rare", new="eager"),
        _ev("ToolCall", tool="delegate"),
        _ev("ToolCall", tool="review"),
        _ev("ToolCall", tool="build"),
    ]
    assert handoff_calls(events) == [
        {"turn": 0, "position": "rare", "model": "m1", "calls": 0, "tools": []},
        {
            "turn": 1,
            "position": "eager",
            "model": "m1",
            "calls": 3,
            "tools": ["delegate", "review", "build"],
        },
    ]
