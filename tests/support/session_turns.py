# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Runs one turn of a session on a driver that keeps every prompt, and reads the record."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from substrate import Initial, read_record
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_records.session_record import turn_replies
from substrate_testing.responders import plain_respond_to
from support.session_build import session_config


class Capture:
    name = "capture"
    respond = plain_respond_to

    def __init__(self, replies: Sequence[str] = ()) -> None:
        self.calls: list[tuple[str, str]] = []
        self._replies = list(replies)

    @property
    def prompts(self) -> list[str]:
        return [prompt for prompt, _system in self.calls]

    def _reply(self, prompt: str) -> str:
        self.calls.append((prompt, ""))
        return self._replies.pop(0) if self._replies else "ok"


def run_turn(root: Path, driver: Capture, text: str, turn_index: int, **settings: object) -> None:
    slash = settings.pop("slash_source", "chat")
    um = UserMessage(text=text, turn_index=turn_index, assembled_prompt="", slash_source=slash)
    topo = SessionTopology(
        config=session_config(
            driver=driver,
            driver_name="capture",
            driver_context_tokens=100_000,
            seed="SEED",
            tools={},
            session_id="s_300",
            workspace_path=str(root.parent),
            first_turn_user_message=um if turn_index == 0 else None,
            **settings,
        )
    )
    if turn_index == 0:
        asyncio.run(topo.run(root, name="session", persistent=True))
    else:
        asyncio.run(topo.resume(root, Initial(SESSION_INPUT, um)))


def record_events(root: Path) -> list[dict[str, Any]]:
    return list(read_record(root, resolve_blobs=True))


def whole_prompt(call: tuple[str, str]) -> str:
    return call[1] + "\n" + call[0]


def last_reply(events: list[dict[str, Any]]) -> str:
    replies = turn_replies(events)
    return replies[-1][1] if replies else ""


def assert_turns_serialized(events: list[dict[str, Any]], turns: int) -> None:
    marks = [event for event in events if event["kind"] in ("UserMessage", "Returned")]
    kinds = [mark["kind"] for mark in marks]
    assert kinds == ["UserMessage", "Returned"] * turns, kinds
    indexes = [mark["payload"]["turn_index"] for mark in marks if mark["kind"] == "UserMessage"]
    assert indexes == list(range(indexes[0], indexes[0] + turns)), indexes
