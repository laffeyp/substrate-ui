# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The small Producers: `session_started`, `first_message`, `return`, `session_end`, and the tool
step with its MCP delivery."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Callable, Mapping
from contextlib import aclosing
from typing import TYPE_CHECKING, Any

from substrate_language_models.model_capabilities import CommandMetadata
from substrate_tools import ToolOutcome, ToolOutput, ToolRunner
from topologies.session.events import Returned
from topologies.session.events import SessionEnded
from topologies.session.events import SessionStarted
from topologies.session.events import ToolCall
from topologies.session.events import ToolCallOrigin
from topologies.session.events import ToolProgress
from topologies.session.events import ToolResult
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import ReturnReason
from topologies.session.session_vocabulary.kinds import SessionEndReason

if TYPE_CHECKING:
    from topologies.session.topology_configuration import SessionConfig


def return_factory() -> Callable[[], Any]:
    async def _return(inp: Any) -> AsyncIterator[Returned]:
        yield Returned(
            turn_index=int(inp.get("turn_index", 0)),
            reason=str(inp.get("reason", ReturnReason.REPLIED)),
            detail=str(inp.get("detail", "")),
        )

    return lambda: _return


def session_end_factory() -> Callable[[], Any]:
    async def _session_end(inp: Any) -> AsyncIterator[SessionEnded]:
        reason = (
            str(inp.get("reason", SessionEndReason.USER_EXIT))
            if hasattr(inp, "get")
            else str(SessionEndReason.USER_EXIT)
        )
        total_turns = int(inp.get("total_turns", 0)) if hasattr(inp, "get") else 0
        yield SessionEnded(reason=reason, total_turns=total_turns)

    return lambda: _session_end


def session_started_factory(config: SessionConfig) -> Callable[[], Any]:
    tool_names = tuple(sorted(config.tools.keys()))
    driver_command = tuple(
        str(a)
        for a in (config.driver.command if isinstance(config.driver, CommandMetadata) else ())
    )

    async def _session_started(_inp: Any) -> AsyncIterator[SessionStarted]:
        yield SessionStarted(
            session_id=config.session_id,
            seed=config.seed,
            driver_model=config.driver_name,
            driver_context_tokens=config.driver_context_tokens,
            tool_suite=tool_names,
            workspace_path=config.workspace_path,
            workspace_shape=config.workspace_shape,
            bundle=config.bundle,
            baseline=dict(config.baseline or {}),
            parent_session_id=config.parent_session_id,
            parent_seq_at_call=config.parent_seq_at_call,
            driver_command=driver_command,
            model_class=config.model_class,
            driver_context_source=config.driver_context_source,
            length=config.length or "",
            tone=config.tone or "",
            handoff=config.handoff or "",
        )

    return lambda: _session_started


def first_message_factory(user_message: UserMessage) -> Callable[[], Any]:
    async def _first_message(_inp: Any) -> AsyncIterator[UserMessage]:
        yield user_message

    return lambda: _first_message


def tool_call_of(given: object) -> ToolCall:
    asked: Mapping[str, Any] = given if isinstance(given, Mapping) else {}
    return ToolCall(
        call_id=str(asked.get("call_id", "?")),
        tool=str(asked.get("tool", "")),
        args=list(asked.get("args", [])),
        step=int(asked.get("step", 0)),
        origin=str(asked.get("origin", ToolCallOrigin.REPLY)),
    )


def tool_event_of(call: ToolCall, piece: ToolOutput | ToolOutcome) -> ToolProgress | ToolResult:
    if isinstance(piece, ToolOutput):
        return ToolProgress(
            call_id=call.call_id,
            tool=call.tool,
            step=call.step,
            chunk=piece.chunk,
            offset=piece.offset,
            eof=piece.eof,
        )
    return ToolResult(
        call_id=call.call_id,
        tool=call.tool,
        output=piece.output,
        step=call.step,
        ok=piece.ok,
        error=piece.error,
        origin=call.origin,
    )


def answer_text(result: ToolResult) -> str:
    if not result.ok:
        return result.error
    if isinstance(result.output, str):
        return result.output
    return json.dumps(result.output, default=str)


def deliver_to_channel(config: SessionConfig, result: ToolResult) -> None:
    if result.origin != ToolCallOrigin.MCP or config.channels is None:
        return
    config.channels.deliver(config.session_id, result.call_id, result.ok, answer_text(result))


type ToolBody = Callable[[object], AsyncIterator[ToolProgress | ToolResult]]


def session_tool_factory(config: SessionConfig) -> Callable[[], ToolBody]:
    def factory() -> ToolBody:
        runner = ToolRunner(config.tools)

        async def run_tool(given: object) -> AsyncIterator[ToolProgress | ToolResult]:
            call = tool_call_of(given)
            async with aclosing(runner.run(call.tool, call.args, call.call_id)) as pieces:
                async for piece in pieces:
                    event = tool_event_of(call, piece)
                    yield event
                    if isinstance(event, ToolResult):
                        deliver_to_channel(config, event)

        return run_tool

    return factory
