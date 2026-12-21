# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Asks a driver for its reply, and gives what it says on the way as the Events of the model step.

A driver answers in one of three ways: by native tool calls, as plain text, or as the stream of a
program that calls tools of its own and, over MCP, those of the session. Each fills a
`DriverAnswer` as it ends.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import time
from collections.abc import AsyncGenerator, AsyncIterator
from contextlib import AbstractContextManager, aclosing
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol, TypeGuard

from substrate import BLOB_THRESHOLD_BYTES, BlobRef, BlobStore
from topologies.session.session_records.current_record import own_record
from substrate_language_models.command_line.stream_parsers import (
    StreamReply,
    StreamText,
    StreamThinking,
    StreamToolCall,
    StreamToolResult,
    StreamUsage,
)
from substrate_language_models.model_call import ModelRequest, ModelUsage, joined_prompt
from substrate_language_models.model_capabilities import (
    CommandMetadata,
    StreamingResponder,
    ToolCallingResponder,
    VisionCapable,
)
from substrate_tools.tool_arguments import named_to_positional, ollama_tools, parse_tool_call
from topologies.session.model_drivers.mcp_channel import McpCall
from topologies.session.model_drivers.mcp_channel import McpChannel
from topologies.session.model_drivers.mcp_channel import calls_substrate_mcp
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReplyFragment
from topologies.session.events import ModelThinking
from topologies.session.events import ToolCall
from topologies.session.events import ToolCallOrigin
from topologies.session.session_vocabulary.kinds import ToolMode

if TYPE_CHECKING:
    from substrate_language_models.ollama.responder import ToolStreamEvent
    from topologies.session.configuration import SessionConfig

type ReplyFrame = ModelThinking | ModelReplyFragment
type HarnessEvent = HarnessToolCall | HarnessToolResult | ToolCall | ReplyFrame
type StreamItem = (
    StreamToolCall
    | StreamToolResult
    | StreamThinking
    | StreamText
    | StreamUsage
    | StreamReply
    | McpCall
)


class NativeStreamer(Protocol):
    def astream_tools(
        self,
        prompt: str,
        tools: list[dict[str, Any]],
        *,
        system: str = "",
        images: tuple[str, ...] = (),
    ) -> AsyncIterator[ToolStreamEvent]: ...


def unmeasured() -> ModelUsage:
    return ModelUsage(model="", prompt_tokens=0, completion_tokens=0, wall_ms=0, estimated=True)


@dataclass
class DriverAnswer:
    kind: str = "answer"
    chosen: Any = ""
    usage: ModelUsage = field(default_factory=unmeasured)
    beside_call: str = ""
    thinking_text: str = ""
    reported_window: int | None = None
    first_call: int | None = None


@dataclass(frozen=True)
class DriverCall:
    config: SessionConfig
    prompt: str
    system_text: str
    turn_index: int
    step: int
    results: list[dict[str, Any]]
    wrap_up_reason: str | None
    tool_mode: ToolMode


def streams_events(driver: object) -> TypeGuard[StreamingResponder]:
    return isinstance(driver, StreamingResponder) and bool(driver.stream_format)


def streams_natively(driver: object) -> TypeGuard[NativeStreamer]:
    return callable(getattr(driver, "astream_tools", None))


def system_keywords(system_text: str) -> dict[str, str]:
    return {"system": system_text} if system_text else {}


def thinking_frames(thinking: str, turn_index: int, step: int) -> list[ModelThinking]:
    return [
        ModelThinking(
            turn_index=turn_index,
            step=step,
            chunk=thinking[offset : offset + BLOB_THRESHOLD_BYTES],
            offset=offset,
            eof=offset + BLOB_THRESHOLD_BYTES >= len(thinking),
        )
        for offset in range(0, len(thinking), BLOB_THRESHOLD_BYTES)
    ]


def usage_of(
    usage: ModelUsage, context_window: int | None = None, first_call: int | None = None
) -> dict[str, Any]:
    recorded: dict[str, Any] = {
        "model": usage.model,
        "prompt_tokens": usage.prompt_tokens,
        "completion_tokens": usage.completion_tokens,
        "wall_ms": usage.wall_ms,
        "estimated": usage.estimated,
    }
    if context_window:
        recorded["context_window"] = int(context_window)
    if first_call:
        recorded["first_call_prompt_tokens"] = int(first_call)
    return recorded


def image_payloads(results: list[dict[str, Any]], record_root: Path) -> tuple[str, ...]:
    payloads: list[str] = []
    for result in results:
        output = result.get("output")
        if not result.get("ok", True) or not isinstance(output, dict):
            continue
        if output.get("$blob") and output.get("width") and output.get("height"):
            blob = BlobRef(sha256=output["$blob"], bytes=output["bytes"])
            payloads.append(base64.b64encode(BlobStore(record_root).get(blob)).decode("ascii"))
    return tuple(payloads)


class ReplyFrames:
    def __init__(self, turn_index: int, step: int) -> None:
        self._turn_index = turn_index
        self._step = step
        self._thinking_length = 0
        self._reply_length = 0

    def thinking(self, text: str, *, eof: bool = False) -> ModelThinking:
        frame = ModelThinking(
            turn_index=self._turn_index,
            step=self._step,
            chunk=text,
            offset=self._thinking_length,
            eof=eof,
        )
        self._thinking_length += len(text)
        return frame

    def reply(self, text: str, *, eof: bool = False) -> ModelReplyFragment:
        frame = ModelReplyFragment(
            chunk=text,
            offset=self._reply_length,
            eof=eof,
            turn_index=self._turn_index,
            step=self._step,
        )
        self._reply_length += len(text)
        return frame

    def ends(self) -> list[ReplyFrame]:
        ends: list[ReplyFrame] = []
        if self._thinking_length:
            ends.append(self.thinking("", eof=True))
        if self._reply_length:
            ends.append(self.reply("", eof=True))
        return ends


class NativeReply:
    def __init__(self, message: dict[str, Any], usage: ModelUsage) -> None:
        self.message = message
        self.usage = usage


async def native_stream(
    driver: NativeStreamer,
    call: DriverCall,
    tools_spec: list[dict[str, Any]],
    images: tuple[str, ...] = (),
) -> AsyncIterator[ReplyFrame | NativeReply]:
    frames = ReplyFrames(call.turn_index, call.step)
    ended: dict[str, Any] = {}
    async for event in driver.astream_tools(
        call.prompt, tools_spec, images=images, **system_keywords(call.system_text)
    ):
        if event.kind == "thinking":
            yield frames.thinking(event.text)
        elif event.kind == "content":
            yield frames.reply(event.text)
        else:
            ended = {"message": event.message, "usage": event.usage}
    for frame in frames.ends():
        yield frame
    yield NativeReply(ended["message"], ended["usage"])


class StreamEnd:
    def __init__(self, error: BaseException | None) -> None:
        self.error = error


async def _read_stream(
    items: AsyncIterator[StreamItem], merged: asyncio.Queue[StreamItem | StreamEnd]
) -> None:
    try:
        async for item in items:
            await merged.put(item)
    except BaseException as error:  # noqa: BLE001 — handed to the step, which raises it
        await merged.put(StreamEnd(error))
    else:
        await merged.put(StreamEnd(None))


async def _read_calls(channel: McpChannel, merged: asyncio.Queue[StreamItem | StreamEnd]) -> None:
    while True:
        await merged.put(await channel.calls.get())


async def _merged_items(
    items: AsyncIterator[StreamItem], channel: McpChannel | None
) -> AsyncGenerator[StreamItem, None]:
    merged: asyncio.Queue[StreamItem | StreamEnd] = asyncio.Queue()
    readers = [asyncio.create_task(_read_stream(items, merged))]
    if channel is not None:
        readers.append(asyncio.create_task(_read_calls(channel, merged)))
    try:
        while True:
            item = await merged.get()
            if not isinstance(item, StreamEnd):
                yield item
            elif item.error is None:
                return
            else:
                raise item.error
    finally:
        for reader in readers:
            if not reader.done():
                reader.cancel()
                with contextlib.suppress(BaseException):
                    await reader


class HarnessStep:
    def __init__(self, turn_index: int, step: int, channel: McpChannel | None) -> None:
        self.frames = ReplyFrames(turn_index, step)
        self.reply = ""
        self.counts: StreamUsage | None = None
        self._turn_index = turn_index
        self._step = step
        self._channel = channel
        self._mcp_calls = 0
        self._echoed_calls: set[str] = set()

    def event_of(self, item: StreamItem) -> HarnessEvent | None:
        match item:
            case McpCall():
                return self._mcp_call(item)
            case StreamToolCall():
                return self._tool_call(item)
            case StreamToolResult():
                return self._tool_result(item)
            case StreamThinking():
                return self.frames.thinking(item.text)
            case StreamText():
                return self.frames.reply(item.text)
            case StreamUsage():
                self.counts = item
            case StreamReply():
                self.reply = item.text
        return None

    def _mcp_call(self, call: McpCall) -> ToolCall:
        call_id = f"mcp{self._step}.{self._mcp_calls}"
        self._mcp_calls += 1
        if self._channel is not None:
            self._channel.pending[call_id] = call.reply
        tools = {} if self._channel is None else self._channel.tools
        return ToolCall(
            call_id=call_id,
            tool=call.tool,
            args=named_to_positional(call.tool, call.arguments, tools),
            step=self._step,
            origin=ToolCallOrigin.MCP,
        )

    def _tool_call(self, call: StreamToolCall) -> HarnessToolCall | None:
        if calls_substrate_mcp(call.tool):
            self._echoed_calls.add(call.call_id)
            return None
        return HarnessToolCall(
            call_id=call.call_id,
            tool=call.tool,
            args=call.args,
            step=self._step,
            turn_index=self._turn_index,
        )

    def _tool_result(self, result: StreamToolResult) -> HarnessToolResult | None:
        if result.call_id in self._echoed_calls:
            return None
        return HarnessToolResult(call_id=result.call_id, ok=result.ok, output=result.output)


def _opened_stream(driver: StreamingResponder, call: DriverCall) -> AsyncIterator[StreamItem]:
    if call.system_text and driver.system_channel:
        return driver.astream(call.prompt, system=call.system_text)
    return driver.astream(joined_prompt(call.system_text, call.prompt))


def _offered_tools(call: DriverCall) -> AbstractContextManager[McpChannel | None]:
    config = call.config
    if call.tool_mode != ToolMode.MCP or call.wrap_up_reason is not None:
        return contextlib.nullcontext()
    if config.channels is None:
        raise ValueError("a session with MCP tools needs SessionConfig.channels")
    return config.channels.open(config.session_id, config.tools)


def _harness_usage(
    driver: StreamingResponder, call: DriverCall, step: HarnessStep, wall_ms: int
) -> ModelUsage:
    model = str(driver.name if isinstance(driver, CommandMetadata) else type(driver).__name__)
    if step.counts is not None:
        return ModelUsage(
            model=model,
            prompt_tokens=step.counts.prompt_tokens,
            completion_tokens=step.counts.completion_tokens,
            wall_ms=wall_ms,
            estimated=False,
        )
    return ModelUsage(
        model=model,
        prompt_tokens=len(joined_prompt(call.system_text, call.prompt).split()),
        completion_tokens=len(step.reply.split()),
        wall_ms=wall_ms,
        estimated=True,
    )


async def harness_call(
    driver: StreamingResponder, call: DriverCall, answer: DriverAnswer
) -> AsyncIterator[HarnessEvent]:
    items = _opened_stream(driver, call)
    started = time.monotonic()
    with _offered_tools(call) as channel:
        step = HarnessStep(call.turn_index, call.step, channel)
        async with aclosing(_merged_items(items, channel)) as merged:
            async for item in merged:
                event = step.event_of(item)
                if event is not None:
                    yield event
    for frame in step.frames.ends():
        yield frame
    answer.chosen = step.reply
    answer.usage = _harness_usage(driver, call, step, int((time.monotonic() - started) * 1000))
    if step.counts is not None:
        answer.reported_window = step.counts.context_window
        answer.first_call = step.counts.first_call_prompt_tokens


async def _whole_native_reply(call: DriverCall) -> NativeReply:
    driver: Any = call.config.driver
    tools_spec = ollama_tools(call.config.tools)
    system = system_keywords(call.system_text)
    if isinstance(driver, ToolCallingResponder):
        return NativeReply(*await driver.achat_tools_metered(call.prompt, tools_spec, **system))
    message = await driver.achat_tools(call.prompt, tools_spec, **system)
    usage = ModelUsage(
        model=str(driver.name if isinstance(driver, CommandMetadata) else "driver"),
        prompt_tokens=len(call.prompt.split()),
        completion_tokens=len(str(message.get("content", "")).split()),
        wall_ms=0,
        estimated=True,
    )
    return NativeReply(message, usage)


def _answer_natively(answer: DriverAnswer, reply: NativeReply, call: DriverCall) -> None:
    answer.usage = reply.usage
    answer.kind, answer.chosen = parse_tool_call(reply.message, call.config.tools)
    answer.beside_call = str(reply.message.get("content", "") or "")


async def native_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[ReplyFrame]:
    driver = call.config.driver
    if not streams_natively(driver):
        whole = await _whole_native_reply(call)
        _answer_natively(answer, whole, call)
        answer.thinking_text = str(whole.message.get("thinking", "") or "")
        return
    async for item in native_stream(driver, call, ollama_tools(call.config.tools)):
        if isinstance(item, NativeReply):
            _answer_natively(answer, item, call)
        else:
            yield item


async def plain_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[ReplyFrame]:
    driver = call.config.driver
    images: tuple[str, ...] = ()
    if isinstance(driver, VisionCapable) and driver.vision_capable():
        images = image_payloads(call.results, own_record())
    if streams_natively(driver):
        async for item in native_stream(driver, call, [], images):
            if isinstance(item, NativeReply):
                answer.chosen = str(item.message["content"]).strip()
                answer.usage = item.usage
            else:
                yield item
        return
    reply = await call.config.driver.respond(
        ModelRequest(prompt=call.prompt, system=call.system_text, images=images)
    )
    answer.chosen, answer.usage = reply.text, reply.usage
    answer.thinking_text = reply.thinking


async def text_or_harness_call(
    call: DriverCall, answer: DriverAnswer
) -> AsyncIterator[HarnessEvent]:
    driver = call.config.driver
    if streams_events(driver):
        async for event in harness_call(driver, call, answer):
            yield event
    else:
        async for frame in plain_call(call, answer):
            yield frame
    if call.wrap_up_reason is None and call.tool_mode == ToolMode.TEXT:
        answer.kind, answer.chosen = parse_tool_call(
            {"content": answer.chosen, "tool_calls": []}, call.config.tools
        )
    else:
        answer.kind = "answer"
