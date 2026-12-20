# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A driver's reply: the native stream, the harness stream with its MCP calls, the thinking frames,
and the calls that choose between them."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypeGuard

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
from substrate.tools.tool import Tool
from substrate.tools.tool_arguments import named_to_positional, ollama_tools, parse_tool_call
from topologies.session.model_drivers.mcp_channel import McpCall
from topologies.session.model_drivers.mcp_channel import calls_substrate_mcp
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReplyFragment
from topologies.session.events import ModelThinking
from topologies.session.events import ToolCall
from topologies.session.events import ToolCallOrigin
from topologies.session.session_vocabulary.kinds import ToolMode

if TYPE_CHECKING:
    from topologies.session.model_drivers.mcp_channel import McpChannels
    from topologies.session.topology_configuration import SessionConfig


def streams_events(driver: object) -> TypeGuard[StreamingResponder]:
    return isinstance(driver, StreamingResponder) and bool(driver.stream_format)


def system_keywords(system_text: str) -> dict[str, str]:
    return {"system": system_text} if system_text else {}


def thinking_frames(thinking: str, turn_index: int, step: int) -> list[ModelThinking]:
    frames: list[ModelThinking] = []
    offset = 0
    while offset < len(thinking):
        end = min(offset + BLOB_THRESHOLD_BYTES, len(thinking))
        frames.append(
            ModelThinking(
                turn_index=turn_index,
                step=step,
                chunk=thinking[offset:end],
                offset=offset,
                eof=end == len(thinking),
            )
        )
        offset = end
    return frames


async def native_stream(
    driver: Any,
    prompt: str,
    tools_spec: list[dict[str, Any]],
    system_text: str,
    *,
    turn_index: int,
    step: int,
    out: dict[str, Any],
    images: tuple[str, ...] = (),
) -> AsyncIterator[ModelThinking | ModelReplyFragment]:
    offsets = {"thinking": 0, "content": 0}
    async for ev in driver.astream_tools(
        prompt, tools_spec, images=images, **system_keywords(system_text)
    ):
        if ev.kind == "thinking":
            yield ModelThinking(
                turn_index=turn_index,
                step=step,
                chunk=ev.text,
                offset=offsets["thinking"],
                eof=False,
            )
            offsets["thinking"] += len(ev.text)
        elif ev.kind == "content":
            yield ModelReplyFragment(
                chunk=ev.text,
                offset=offsets["content"],
                eof=False,
                turn_index=turn_index,
                step=step,
            )
            offsets["content"] += len(ev.text)
        else:
            out["message"], out["usage"] = ev.message, ev.usage
    if offsets["thinking"]:
        yield ModelThinking(
            turn_index=turn_index, step=step, chunk="", offset=offsets["thinking"], eof=True
        )
    if offsets["content"]:
        yield ModelReplyFragment(
            chunk="", offset=offsets["content"], eof=True, turn_index=turn_index, step=step
        )


async def harness_stream(
    driver: StreamingResponder,
    prompt: str,
    system_text: str,
    *,
    step: int,
    turn_index: int,
    out: dict[str, Any],
    session_id: str = "",
    mcp_tools: dict[str, Tool] | None = None,
    channels: McpChannels | None = None,
) -> AsyncIterator[
    HarnessToolCall | HarnessToolResult | ToolCall | ModelThinking | ModelReplyFragment
]:
    if system_text and driver.system_channel:
        items = driver.astream(prompt, system=system_text)
    else:
        items = driver.astream(joined_prompt(system_text, prompt))
    started = time.monotonic()
    reply = ""
    counts: StreamUsage | None = None
    done = object()
    merged: asyncio.Queue[Any] = asyncio.Queue()
    offsets = {"thinking": 0, "content": 0}

    async def pump() -> None:
        try:
            async for item in items:
                await merged.put(item)
        except BaseException as e:  # noqa: BLE001 — handed to the reader, which re-raises it
            await merged.put(e)
        else:
            await merged.put(done)

    if mcp_tools is not None and channels is None:
        raise ValueError("a session with MCP tools needs SessionConfig.channels")
    channel_cm = (
        channels.open(session_id, mcp_tools)
        if channels is not None and mcp_tools is not None
        else contextlib.nullcontext()
    )
    with channel_cm as channel:
        forward: asyncio.Task[Any] | None = None
        if channel is not None:

            async def forward_calls() -> None:
                while True:
                    await merged.put(await channel.calls.get())

            forward = asyncio.ensure_future(forward_calls())
        reader = asyncio.ensure_future(pump())
        mcp_n = 0
        echoed: set[str] = set()
        try:
            while True:
                item = await merged.get()
                if item is done:
                    break
                if isinstance(item, BaseException):
                    raise item
                if isinstance(item, McpCall):
                    call_id = f"mcp{step}.{mcp_n}"
                    mcp_n += 1
                    if channel is not None:
                        channel.pending[call_id] = item.reply
                    yield ToolCall(
                        call_id=call_id,
                        tool=item.tool,
                        args=named_to_positional(item.tool, item.arguments, mcp_tools or {}),
                        step=step,
                        origin=ToolCallOrigin.MCP,
                    )
                elif isinstance(item, StreamToolCall) and calls_substrate_mcp(item.tool):
                    echoed.add(item.call_id)
                elif isinstance(item, StreamToolResult) and item.call_id in echoed:
                    pass
                elif isinstance(item, StreamToolCall):
                    yield HarnessToolCall(
                        call_id=item.call_id,
                        tool=item.tool,
                        args=item.args,
                        step=step,
                        turn_index=turn_index,
                    )
                elif isinstance(item, StreamToolResult):
                    yield HarnessToolResult(call_id=item.call_id, ok=item.ok, output=item.output)
                elif isinstance(item, StreamThinking):
                    yield ModelThinking(
                        turn_index=turn_index,
                        step=step,
                        chunk=item.text,
                        offset=offsets["thinking"],
                        eof=False,
                    )
                    offsets["thinking"] += len(item.text)
                elif isinstance(item, StreamText):
                    yield ModelReplyFragment(
                        chunk=item.text,
                        offset=offsets["content"],
                        eof=False,
                        turn_index=turn_index,
                        step=step,
                    )
                    offsets["content"] += len(item.text)
                elif isinstance(item, StreamUsage):
                    counts = item
                elif isinstance(item, StreamReply):
                    reply = item.text
        finally:
            for task in (reader, forward):
                if task is not None and not task.done():
                    task.cancel()
                    with contextlib.suppress(BaseException):
                        await task
    if offsets["thinking"]:
        yield ModelThinking(
            turn_index=turn_index, step=step, chunk="", offset=offsets["thinking"], eof=True
        )
    if offsets["content"]:
        yield ModelReplyFragment(
            chunk="", offset=offsets["content"], eof=True, turn_index=turn_index, step=step
        )
    wall_ms = int((time.monotonic() - started) * 1000)
    name = str(driver.name if isinstance(driver, CommandMetadata) else type(driver).__name__)
    if counts is not None:
        usage = ModelUsage(
            model=name,
            prompt_tokens=counts.prompt_tokens,
            completion_tokens=counts.completion_tokens,
            wall_ms=wall_ms,
            estimated=False,
        )
    else:
        usage = ModelUsage(
            model=name,
            prompt_tokens=len(joined_prompt(system_text, prompt).split()),
            completion_tokens=len(reply.split()),
            wall_ms=wall_ms,
            estimated=True,
        )
    out["text"] = reply
    out["usage"] = usage
    out["context_window"] = counts.context_window if counts is not None else None
    out["first_call_prompt_tokens"] = (
        counts.first_call_prompt_tokens if counts is not None else None
    )


def usage_of(
    usage: ModelUsage, context_window: int | None = None, first_call: int | None = None
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "model": usage.model,
        "prompt_tokens": usage.prompt_tokens,
        "completion_tokens": usage.completion_tokens,
        "wall_ms": usage.wall_ms,
        "estimated": usage.estimated,
    }
    if context_window:
        out["context_window"] = int(context_window)
    if first_call:
        out["first_call_prompt_tokens"] = int(first_call)
    return out


def image_payloads(results: list[dict[str, Any]], record_root: Path) -> tuple[str, ...]:
    out: list[str] = []
    for r in results:
        if not r.get("ok", True):
            continue
        o = r.get("output")
        if not (isinstance(o, dict) and o.get("$blob") and o.get("width") and o.get("height")):
            continue
        data = BlobStore(record_root).get(BlobRef(sha256=o["$blob"], bytes=o["bytes"]))
        out.append(base64.b64encode(data).decode("ascii"))
    return tuple(out)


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


async def native_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[Any]:
    driver: Any = call.config.driver
    tools = call.config.tools
    streamed: dict[str, Any] = {}
    if callable(getattr(driver, "astream_tools", None)):
        async for stream_frame in native_stream(
            driver,
            call.prompt,
            ollama_tools(tools),
            call.system_text,
            turn_index=call.turn_index,
            step=call.step,
            out=streamed,
        ):
            yield stream_frame
        message, answer.usage = streamed["message"], streamed["usage"]
    elif isinstance(driver, ToolCallingResponder):
        message, answer.usage = await driver.achat_tools_metered(
            call.prompt, ollama_tools(tools), **system_keywords(call.system_text)
        )
    else:
        message = await driver.achat_tools(
            call.prompt, ollama_tools(tools), **system_keywords(call.system_text)
        )
        answer.usage = ModelUsage(
            model=str(driver.name if isinstance(driver, CommandMetadata) else "driver"),
            prompt_tokens=len(call.prompt.split()),
            completion_tokens=len(str(message.get("content", "")).split()),
            wall_ms=0,
            estimated=True,
        )
    answer.kind, answer.chosen = parse_tool_call(message, tools)
    answer.beside_call = str(message.get("content", "") or "")
    if not streamed:
        answer.thinking_text = str(message.get("thinking", "") or "")


async def harness_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[Any]:
    config = call.config
    mcp_tools = (
        config.tools if call.tool_mode == ToolMode.MCP and call.wrap_up_reason is None else None
    )
    box: dict[str, Any] = {}
    async for harness_event in harness_stream(
        config.driver,  # type: ignore[arg-type]
        call.prompt,
        call.system_text,
        step=call.step,
        turn_index=call.turn_index,
        out=box,
        session_id=config.session_id,
        mcp_tools=mcp_tools,
        channels=config.channels,
    ):
        yield harness_event
    answer.chosen, answer.usage = box["text"], box["usage"]
    answer.reported_window = box.get("context_window")
    answer.first_call = box.get("first_call_prompt_tokens")


async def plain_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[Any]:
    driver: Any = call.config.driver
    images: tuple[str, ...] = ()
    if isinstance(driver, VisionCapable) and driver.vision_capable():
        images = image_payloads(call.results, own_record())
    if callable(getattr(driver, "astream_tools", None)):
        streamed: dict[str, Any] = {}
        async for stream_frame in native_stream(
            driver,
            call.prompt,
            [],
            call.system_text,
            turn_index=call.turn_index,
            step=call.step,
            out=streamed,
            images=images,
        ):
            yield stream_frame
        answer.chosen = str(streamed["message"]["content"]).strip()
        answer.usage = streamed["usage"]
    else:
        reply = await driver.respond(
            ModelRequest(prompt=call.prompt, system=call.system_text, images=images)
        )
        answer.chosen, answer.usage = reply.text, reply.usage
        answer.thinking_text = reply.thinking


async def text_or_harness_call(call: DriverCall, answer: DriverAnswer) -> AsyncIterator[Any]:
    if streams_events(call.config.driver):
        async for harness_event in harness_call(call, answer):
            yield harness_event
    else:
        async for stream_frame in plain_call(call, answer):
            yield stream_frame
    if call.wrap_up_reason is None and call.tool_mode == ToolMode.TEXT:
        answer.kind, answer.chosen = parse_tool_call(
            {"content": answer.chosen, "tool_calls": []}, call.config.tools
        )
    else:
        answer.kind = "answer"
