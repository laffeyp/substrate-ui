# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A continued conversation: the turns of an earlier session as the events a history renders.

`continued_session_events` reads the turns a continued session carries into events numbered
-N..-1, marked `continued` so no trigger acts on them (K351); `continued_turns` groups those
events by turn, with seqs below zero, for the history window.
"""

from __future__ import annotations

from typing import Any

from topologies.session.prompt_assembly.model_prompt import group_by_turn
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReply
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE


def continued_session_events(continued: dict[str, Any]) -> list[Any]:

    events = [e for e in continued.get("turns") or [] if isinstance(e, dict)]
    tool = str((continued.get("provenance") or {}).get("tool", "continued"))
    messages = sum(1 for e in events if e.get("kind") == UserMessage.__name__)
    index = -messages - 1
    out: list[Any] = []
    for event in events:
        kind = event.get("kind")
        payload = event.get("payload") or {}
        if kind == UserMessage.__name__:
            index += 1
            text = str(payload.get("text", ""))
            out.append(
                UserMessage(
                    text=text,
                    turn_index=index,
                    assembled_prompt=text,
                    slash_source=CONTINUED_SLASH_SOURCE,
                )
            )
        elif index < -messages:
            continue
        elif kind == ModelReply.__name__:
            out.append(
                ModelReply(
                    text=str(payload.get("text", "")),
                    stop_reason=str(payload.get("stop_reason", "end_turn")),
                    usage={
                        "model": tool,
                        "prompt_tokens": 0,
                        "completion_tokens": 0,
                        "wall_ms": 0,
                        "estimated": True,
                    },
                    turn_index=index,
                    step=0,
                )
            )
        elif kind == HarnessToolCall.__name__:
            out.append(
                HarnessToolCall(
                    call_id=str(payload.get("call_id", "")),
                    tool=str(payload.get("tool", "?")),
                    args=dict(payload.get("args") or {}),
                    step=0,
                    turn_index=index,
                )
            )
        elif kind == HarnessToolResult.__name__:
            out.append(
                HarnessToolResult(
                    call_id=str(payload.get("call_id", "")),
                    ok=bool(payload.get("ok", True)),
                    output=str(payload.get("output", "")),
                )
            )
    return out


def continued_turns(continued: dict[str, Any] | None) -> list[list[dict[str, Any]]]:
    if not continued:
        return []
    from msgspec.structs import asdict

    events = continued_session_events(continued)
    return group_by_turn(
        [
            {"seq": i - len(events), "kind": type(e).__name__, "payload": asdict(e)}
            for i, e in enumerate(events)
        ]
    )


__all__ = ["continued_session_events", "continued_turns"]
