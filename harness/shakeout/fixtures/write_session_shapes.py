# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write two finished sessions into $SUBSTRATE_HOME, and print their ids as JSON.

Both hold the same two turns. `old` holds the shape of the first sessions: a turn ends with
ModelReply, FinalAnswer (the same text) and Park. `new` holds today's: a ModelReply for each model
call, with its stop_reason and usage, and Returned at the end of the turn; it opens with the
SessionWarning that a prompt source writes when it fails. A topology of one Producer yields the
events of each, so substrate writes the records, and the window can attach to them.

The gate both_session_shapes runs it: python harness/shakeout/fixtures/write_session_shapes.py
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

from msgspec import Struct

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

from substrate import all_completed
from topologies.session.events import (
    FinalAnswer,
    ModelReply,
    Park,
    Returned,
    SessionWarning,
    ToolCall,
    ToolResult,
    UserMessage,
)
from substrate import Initial, Producer, Topology
from topologies.session.session_management.sessions import Sessions


class _V2:
    class ModelReply(Struct, frozen=True):
        text: str
        model_usage: dict[str, Any]
        turn_index: int


_USAGE = {
    "model": "fixture",
    "prompt_tokens": 9,
    "completion_tokens": 3,
    "wall_ms": 40,
    "estimated": False,
}


def _old() -> list[Any]:
    return [
        UserMessage(
            text="add 2 and 3", turn_index=0, assembled_prompt="add 2 and 3", slash_source="chat"
        ),
        ToolCall(call_id="c0", tool="add", args=[2, 3], step=0),
        ToolResult(call_id="c0", tool="add", output=5, step=0),
        _V2.ModelReply(text="It is 5.", model_usage={}, turn_index=0),
        FinalAnswer(text="It is 5.", steps=1),
        Park(awaiting="UserMessage", turn_index=0, reason="final_answer"),
        UserMessage(text="thanks", turn_index=1, assembled_prompt="thanks", slash_source="chat"),
        _V2.ModelReply(text="Any time.", model_usage={}, turn_index=1),
        FinalAnswer(text="Any time.", steps=0),
        Park(awaiting="UserMessage", turn_index=1, reason="final_answer"),
    ]


def _new() -> list[Any]:
    return [
        SessionWarning(
            session_id="fixture",
            kind="fragment_source_failed",
            seed_tokens=0,
            driver_context_tokens=0,
            source_name="role",
            detail="FileNotFoundError('reviewer.md')",
        ),
        UserMessage(
            text="add 2 and 3", turn_index=0, assembled_prompt="add 2 and 3", slash_source="chat"
        ),
        ModelReply(text="", stop_reason="tool_use", usage=_USAGE, turn_index=0, step=0),
        ToolCall(call_id="c0", tool="add", args=[2, 3], step=0),
        ToolResult(call_id="c0", tool="add", output=5, step=0),
        ModelReply(text="It is 5.", stop_reason="end_turn", usage=_USAGE, turn_index=0, step=1),
        Returned(turn_index=0, reason="replied"),
        UserMessage(text="thanks", turn_index=1, assembled_prompt="thanks", slash_source="chat"),
        ModelReply(text="Any time.", stop_reason="end_turn", usage=_USAGE, turn_index=1, step=0),
        Returned(turn_index=1, reason="replied"),
    ]


def _topology(events: list[Any]) -> Topology:
    schemas = tuple({type(e).__name__: type(e) for e in events}.values())

    async def fixture(_started: dict[str, object]) -> AsyncIterator[Any]:
        for e in events:
            yield e

    producer = Producer(fixture, schemas, deterministic=True)
    return Topology(
        producers=(producer,),
        initial=(Initial(producer, {}),),
        termination=all_completed(),
    )


def main() -> None:
    home = Path(os.environ["SUBSTRATE_HOME"])
    sessions = Sessions(base=home / "sessions", on_session_created=lambda manifest: None)
    ids: dict[str, str] = {}
    for label, events in (("old", _old()), ("new", _new())):
        sid = f"s_{uuid.uuid4().hex[:24]}"
        workspace = home / "sessions" / sid / "workspace"
        workspace.mkdir(parents=True, exist_ok=True)
        manifest = sessions.catalog.create(
            session_id=sid,
            name=f"shape-{label}",
            driver="deterministic",
            workspace=str(workspace),
            workspace_shape="flat",
            bundle=None,
            seed="",
        )
        record_root = Path(manifest.record_root)
        asyncio.run(_topology(events).run(record_root, name="session", persistent=True))
        ids[label] = sid
    print(json.dumps(ids))


if __name__ == "__main__":
    main()
