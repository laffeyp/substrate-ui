# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a call of a driver gives when its stream fails, is cancelled, counts nothing or offers no
tools, what the program is sent, and the answer of a native driver that does not stream."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest

from substrate_language_models.command_line.stream_parsers import (
    CLAUDE_STREAM_JSON,
    StreamReply,
    StreamText,
    StreamThinking,
)
from substrate_language_models.model_call import ModelUsage
from substrate_tools.calculator import CALCULATOR
from support.session_build import session_config
from topologies.session.events import ModelReplyFragment
from topologies.session.events import ModelThinking
from topologies.session.events import ToolCall
from topologies.session.model_drivers.mcp_channel import McpChannels
from topologies.session.model_drivers.response_execution import DriverAnswer
from topologies.session.model_drivers.response_execution import DriverCall
from topologies.session.model_drivers.response_execution import native_call
from topologies.session.model_drivers.response_execution import text_or_harness_call
from topologies.session.session_vocabulary.kinds import ToolMode

SESSION_ID = "s_outcomes"
ADD_CALL = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {"name": "add", "arguments": {"a": 2, "b": 3}},
}


class _Program:
    stream_format = CLAUDE_STREAM_JSON

    def __init__(
        self, *items: object, system_channel: bool = True, error: Exception | None = None
    ) -> None:
        self.system_channel = system_channel
        self.asked: list[tuple[str, str]] = []
        self._items = items
        self._error = error

    async def astream(self, prompt: str, *, system: str = "") -> AsyncIterator[object]:
        self.asked.append((system, prompt))
        for item in self._items:
            yield item
        if self._error is not None:
            raise self._error


class _ProgramThatCallsAndWaits:
    stream_format = CLAUDE_STREAM_JSON
    system_channel = True

    def __init__(self, channels: McpChannels) -> None:
        self.answer: asyncio.Task[dict[str, Any] | None] | None = None
        self.call_was_open_at_the_end = False
        self._channels = channels

    async def astream(self, prompt: str, *, system: str = "") -> AsyncIterator[object]:
        self.answer = asyncio.create_task(
            asyncio.to_thread(self._channels.handle_jsonrpc, SESSION_ID, ADD_CALL)
        )
        try:
            yield StreamText("working")
            await asyncio.Event().wait()
        finally:
            self.call_was_open_at_the_end = not self.answer.done()


class _WholeNative:
    async def achat_tools(
        self, prompt: str, tools: list[dict[str, object]], *, system: str = ""
    ) -> dict[str, object]:
        calls = [{"function": {"name": "add", "arguments": {"a": 2, "b": 3}}}]
        return {"content": "adding them", "thinking": "two and three", "tool_calls": calls}


class _MeteredNative(_WholeNative):
    async def achat_tools_metered(
        self, prompt: str, tools: list[dict[str, object]], *, system: str = ""
    ) -> tuple[dict[str, object], ModelUsage]:
        return await self.achat_tools(prompt, tools, system=system), ModelUsage("native", 7, 4, 9)


def _call(
    driver: object,
    tmp_path: Path,
    *,
    tool_mode: ToolMode = ToolMode.NONE,
    channels: McpChannels | None = None,
    wrap_up_reason: str | None = None,
) -> DriverCall:
    config = session_config(
        driver=driver,
        tools=dict(CALCULATOR),
        session_id=SESSION_ID,
        workspace_path=str(tmp_path),
        channels=channels,
    )
    return DriverCall(config, "three words here", "be brief", 0, 0, [], wrap_up_reason, tool_mode)


async def _ended(call: DriverCall) -> DriverAnswer:
    answer = DriverAnswer()
    async for _event in text_or_harness_call(call, answer):
        pass
    return answer


@pytest.mark.asyncio
async def test_a_stream_that_fails_raises_its_own_error_after_the_frames_it_gave(
    tmp_path: Path,
) -> None:
    program = _Program(
        StreamThinking("so"), StreamText("half"), error=RuntimeError("timed out after 5s")
    )
    answer = DriverAnswer()
    events: list[object] = []

    with pytest.raises(RuntimeError, match="^timed out after 5s$"):
        async for event in text_or_harness_call(_call(program, tmp_path), answer):
            events.append(event)

    assert events == [
        ModelThinking(turn_index=0, step=0, chunk="so", offset=0, eof=False),
        ModelReplyFragment(chunk="half", offset=0, eof=False, turn_index=0, step=0),
    ]
    assert answer == DriverAnswer()


@pytest.mark.asyncio
async def test_a_cancelled_step_stops_the_program_and_then_answers_its_open_call(
    tmp_path: Path,
) -> None:
    channels = McpChannels()
    program = _ProgramThatCallsAndWaits(channels)
    call = _call(program, tmp_path, tool_mode=ToolMode.MCP, channels=channels)
    events: list[object] = []
    has_called = asyncio.Event()

    async def step() -> None:
        async for event in text_or_harness_call(call, DriverAnswer()):
            events.append(event)
            if isinstance(event, ToolCall):
                has_called.set()

    running = asyncio.create_task(step())
    await asyncio.wait_for(has_called.wait(), 30)
    running.cancel()
    with pytest.raises(asyncio.CancelledError):
        await running

    assert program.call_was_open_at_the_end
    assert program.answer is not None
    refused = await asyncio.wait_for(program.answer, 30)
    assert refused is not None
    assert refused["result"] == {
        "content": [
            {"type": "text", "text": "the session's model step ended before the call returned"}
        ],
        "isError": True,
    }
    assert [event.eof for event in events if isinstance(event, ModelReplyFragment)] == [False]


@pytest.mark.asyncio
async def test_mcp_tools_without_channels_are_refused_before_the_program_runs(
    tmp_path: Path,
) -> None:
    program = _Program(StreamReply("done"))

    with pytest.raises(ValueError, match=r"needs SessionConfig\.channels"):
        await _ended(_call(program, tmp_path, tool_mode=ToolMode.MCP))

    assert program.asked == []


@pytest.mark.asyncio
async def test_a_step_that_wraps_up_offers_no_tools(tmp_path: Path) -> None:
    program = _Program(StreamReply("done"))
    call = _call(program, tmp_path, tool_mode=ToolMode.MCP, wrap_up_reason="budget reached")

    answer = await _ended(call)

    assert (answer.kind, answer.chosen) == ("answer", "done")


@pytest.mark.asyncio
async def test_a_stream_that_counts_nothing_is_counted_by_its_words(tmp_path: Path) -> None:
    answer = await _ended(_call(_Program(StreamReply("two words")), tmp_path))

    assert (answer.usage.model, answer.usage.estimated) == ("_Program", True)
    assert (answer.usage.prompt_tokens, answer.usage.completion_tokens) == (5, 2)
    assert (answer.reported_window, answer.first_call) == (None, None)


@pytest.mark.parametrize(
    ("system_channel", "asked"),
    [(True, ("be brief", "three words here")), (False, ("", "be brief\n\nthree words here"))],
)
@pytest.mark.asyncio
async def test_the_system_text_goes_on_its_channel_or_before_the_prompt(
    tmp_path: Path, *, system_channel: bool, asked: tuple[str, str]
) -> None:
    program = _Program(StreamReply("done"), system_channel=system_channel)

    await _ended(_call(program, tmp_path))

    assert program.asked == [asked]


@pytest.mark.parametrize(
    ("driver", "usage"),
    [
        (_MeteredNative(), ModelUsage("native", 7, 4, 9)),
        (_WholeNative(), ModelUsage("driver", 3, 2, 0, estimated=True)),
    ],
)
@pytest.mark.asyncio
async def test_a_native_driver_that_does_not_stream_answers_whole(
    tmp_path: Path, driver: object, usage: ModelUsage
) -> None:
    answer = DriverAnswer()

    frames = [frame async for frame in native_call(_call(driver, tmp_path), answer)]

    assert frames == []
    assert (answer.kind, answer.chosen) == ("tool", ("add", [2, 3]))
    assert (answer.beside_call, answer.thinking_text) == ("adding them", "two and three")
    assert answer.usage == usage
