# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The handoff control's measure: per turn of a session record, how many times the model handed work
to a topology."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from substrate.topologies.tool_loop.events import ToolCall
from topologies.session.events import SessionChanged
from topologies.session.events import SessionStarted
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import HANDOFF_TOOLS
from topologies.session.session_vocabulary.controls import Control


def handoff_calls(events: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    position = str(HANDOFF_DEFAULT)
    model = ""
    rows: list[dict[str, Any]] = []
    for e in events:
        kind = e.get("kind")
        payload = e.get("payload") or {}
        if kind == SessionStarted.__name__:
            position = str(payload.get("handoff") or HANDOFF_DEFAULT)
            model = str(payload.get("driver_model") or "")
        elif kind == SessionChanged.__name__ and payload.get("field") in (
            Control.HANDOFF,
            "driver",
        ):
            key = "position" if payload.get("field") == Control.HANDOFF else "model"
            value = str(payload.get("new") or (HANDOFF_DEFAULT if key == "position" else model))
            if key == "position":
                position = value
            else:
                model = value
            if rows:
                rows[-1][key] = value
        elif kind == UserMessage.__name__:
            turn = int(payload.get("turn_index", len(rows)))
            rows.append(
                {"turn": turn, "position": position, "model": model, "calls": 0, "tools": []}
            )
        elif kind == ToolCall.__name__ and rows and payload.get("tool") in HANDOFF_TOOLS:
            rows[-1]["calls"] += 1
            rows[-1]["tools"].append(str(payload.get("tool")))
    return rows


__all__ = ["handoff_calls"]
