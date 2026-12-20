# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Tests that the output of a running tool is on the record, in order, before its result."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_tools import Tool, ToolContext
from support.session_build import session_config
from topologies.session.events import ToolProgress, ToolResult, UserMessage
from topologies.session.topology_definition import session_topology


def _count(arguments: list[Any], context: ToolContext) -> str:
    for number in range(3):
        context.report_progress(str(number), offset=number, eof=number == 2)
    return "counted"


async def test_the_output_of_a_running_tool_stands_before_its_result(tmp_path: Path) -> None:
    session = session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            tools={"count": Tool("count", "count()", True, _count)},
            script=[("count", [])],
            session_id="s_progress",
            workspace_path=str(tmp_path),
            first_turn_user_message=UserMessage(
                text="count", turn_index=0, assembled_prompt="", slash_source="chat"
            ),
        )
    )

    await session.run(tmp_path / "record", persistent=True)

    call = {"call_id": "c0", "tool": "count", "step": 0}
    result = {**call, "output": "counted", "ok": True, "error": "", "origin": "reply"}
    assert [
        (event["kind"], event["producer"]["kind"], event["payload"])
        for event in read_record(tmp_path / "record")
        if event["kind"] in {ToolProgress.__name__, ToolResult.__name__}
    ] == [
        ("ToolProgress", "tool", {**call, "chunk": "0", "offset": 0, "eof": False}),
        ("ToolProgress", "tool", {**call, "chunk": "1", "offset": 1, "eof": False}),
        ("ToolProgress", "tool", {**call, "chunk": "2", "offset": 2, "eof": True}),
        ("ToolResult", "tool", result),
    ]
