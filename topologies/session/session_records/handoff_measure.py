# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The handoff measure: for each turn of a session, how often the model handed work on."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

from topologies.session.events import SessionChanged
from topologies.session.events import SessionStarted
from topologies.session.events import ToolCall
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import HANDOFF_TOOLS
from topologies.session.session_vocabulary.controls import Control


def _setting_changed_by(payload: Mapping[str, Any], settings: Mapping[str, str]) -> dict[str, str]:
    new = payload.get("new")
    if payload.get("field") == Control.HANDOFF:
        return {"position": str(new or HANDOFF_DEFAULT)}
    if payload.get("field") == "driver":
        return {"model": str(new or settings["model"])}
    return {}


def handoff_calls(events: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    settings = {"position": str(HANDOFF_DEFAULT), "model": ""}
    rows: list[dict[str, Any]] = []
    for event in events:
        kind, payload = event.get("kind"), event.get("payload") or {}
        if kind == SessionStarted.__name__:
            settings = {
                "position": str(payload.get("handoff") or HANDOFF_DEFAULT),
                "model": str(payload.get("driver_model") or ""),
            }
        elif kind == SessionChanged.__name__:
            changed = _setting_changed_by(payload, settings)
            settings.update(changed)
            if rows:
                rows[-1].update(changed)
        elif kind == UserMessage.__name__:
            turn = int(payload.get("turn_index", len(rows)))
            rows.append({"turn": turn, **settings, "calls": 0, "tools": []})
        elif kind == ToolCall.__name__ and rows and payload.get("tool") in HANDOFF_TOOLS:
            rows[-1]["calls"] += 1
            rows[-1]["tools"].append(str(payload["tool"]))
    return rows


__all__ = ["handoff_calls"]
