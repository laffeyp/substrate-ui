# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The turns of an earlier session as the events of the one that continues it.

They are numbered -N to -1 and marked `continued`, so that no Trigger acts on them.
`continued_turns` groups them by turn for the history window, with sequence numbers below zero.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from msgspec.structs import asdict

from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReply
from topologies.session.events import UserMessage
from topologies.session.prompt_assembly.model_prompt import group_by_turn
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE

type ContinuedEvent = UserMessage | ModelReply | HarnessToolCall | HarnessToolResult


def _message(payload: dict[str, Any], turn_index: int, _tool: str) -> UserMessage:
    text = str(payload.get("text", ""))
    return UserMessage(
        text=text,
        turn_index=turn_index,
        assembled_prompt=text,
        slash_source=CONTINUED_SLASH_SOURCE,
    )


def _reply(payload: dict[str, Any], turn_index: int, tool: str) -> ModelReply:
    return ModelReply(
        text=str(payload.get("text", "")),
        stop_reason=str(payload.get("stop_reason", "end_turn")),
        usage={
            "model": tool,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "wall_ms": 0,
            "estimated": True,
        },
        turn_index=turn_index,
        step=0,
    )


def _tool_call(payload: dict[str, Any], turn_index: int, _tool: str) -> HarnessToolCall:
    return HarnessToolCall(
        call_id=str(payload.get("call_id", "")),
        tool=str(payload.get("tool", "?")),
        args=dict(payload.get("args") or {}),
        step=0,
        turn_index=turn_index,
    )


def _tool_result(payload: dict[str, Any], _turn_index: int, _tool: str) -> HarnessToolResult:
    return HarnessToolResult(
        call_id=str(payload.get("call_id", "")),
        ok=bool(payload.get("ok", True)),
        output=str(payload.get("output", "")),
    )


_BUILDERS: dict[str, Callable[[dict[str, Any], int, str], ContinuedEvent]] = {
    UserMessage.__name__: _message,
    ModelReply.__name__: _reply,
    HarnessToolCall.__name__: _tool_call,
    HarnessToolResult.__name__: _tool_result,
}


def continued_session_events(continued: dict[str, Any]) -> list[ContinuedEvent]:
    recorded = [event for event in continued.get("turns") or [] if isinstance(event, dict)]
    tool = str((continued.get("provenance") or {}).get("tool", "continued"))
    messages = sum(1 for event in recorded if event.get("kind") == UserMessage.__name__)
    turn_index = before_the_first = -messages - 1
    events: list[ContinuedEvent] = []
    for event in recorded:
        kind = str(event.get("kind"))
        if kind == UserMessage.__name__:
            turn_index += 1
        if kind in _BUILDERS and turn_index > before_the_first:
            events.append(_BUILDERS[kind](event.get("payload") or {}, turn_index, tool))
    return events


def continued_turns(continued: dict[str, Any] | None) -> list[list[dict[str, Any]]]:
    if not continued:
        return []
    events = continued_session_events(continued)
    return group_by_turn(
        [
            {"seq": place - len(events), "kind": type(event).__name__, "payload": asdict(event)}
            for place, event in enumerate(events)
        ]
    )


__all__ = ["continued_session_events", "continued_turns"]
