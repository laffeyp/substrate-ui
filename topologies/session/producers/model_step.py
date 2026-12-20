# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `model` Producer: one model call of a turn, in the order it writes Events.

A step runs a driver command, or reads the history, drains the notices of ended work, composes the
prompt, then answers from a script, a native call, or a text or harness call, and writes the reply.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from substrate import read_range
from substrate_language_models.model_call import ModelRequest, ModelUsage, Responder
from substrate_language_models.model_capabilities import (
    ToolCallingResponder,
)
from substrate_language_models.token_count import count_tokens
from substrate_tools.tool import Tool
from substrate_tools.tool_arguments import describe_suite
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.prompt_assembly.notices import background_notice
from topologies.session.prompt_assembly.notices import run_notice
from topologies.session.model_drivers.response_execution import DriverAnswer
from topologies.session.model_drivers.response_execution import DriverCall
from topologies.session.model_drivers.response_execution import native_call
from topologies.session.session_records.current_record import own_record
from topologies.session.model_drivers.response_execution import streams_events
from topologies.session.model_drivers.response_execution import text_or_harness_call
from topologies.session.model_drivers.response_execution import thinking_frames
from topologies.session.model_drivers.response_execution import usage_of
from topologies.session.events import BackgroundTaskEnded
from topologies.session.events import ModelReply
from topologies.session.events import PromptComposed
from topologies.session.events import ToolCall
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TranscriptCompacted
from topologies.session.session_vocabulary.kinds import COMPACTION_REASON_WINDOW_EXCEEDED
from topologies.session.session_vocabulary.kinds import COMPACTION_ROLLING_WINDOW
from topologies.session.session_vocabulary.kinds import COMPACTION_TOOL_OUTPUT_CLEARED
from topologies.session.session_vocabulary.kinds import PROMPT_STRATEGY_MODEL_INPUT
from topologies.session.session_vocabulary.kinds import StopReason
from topologies.session.session_vocabulary.kinds import ToolMode

if TYPE_CHECKING:
    from topologies.session.topology_configuration import SessionConfig

MAX_CONSECUTIVE_FAILS = 3

WRAP_UP_DIRECTIVE = (
    "You cannot call more tools this turn ({reason}). "
    "Answer the user in plain text with what you have. If the tool "
    "failed, explain why in one or two sentences and suggest a "
    "workable next step. Do not emit a tool call — plain text only."
)
JSON_TOOL_CALL_DIRECTIVE = (
    'Reply with EITHER a single JSON object {"name": "<tool>", "arguments": {...}} to '
    "call a tool, OR your final answer as plain text. Output only one of those."
)


@dataclass(frozen=True)
class StepRequest:
    step: int
    results: list[dict[str, Any]]
    final: bool
    turn_index: int
    fragments: list[Any]
    driver_command: Any
    ticket: Any


def answer_text_from_results(results: list[dict[str, Any]]) -> str:
    if not results:
        return "no result"
    last = results[-1]
    if not last.get("ok", True):
        return f"stopped: {last.get('error', 'tool failed')}"
    return str(last.get("output", ""))


def tool_mode_of(driver: Responder, tools: dict[str, Tool], mcp: bool) -> ToolMode:
    if not tools:
        return ToolMode.NONE
    if isinstance(driver, ToolCallingResponder):
        return ToolMode.NATIVE
    if mcp and streams_events(driver):
        return ToolMode.MCP
    return ToolMode.TEXT


def step_request(inp: Any) -> StepRequest:
    asked = hasattr(inp, "get")
    return StepRequest(
        step=int(inp.get("step", 0)) if asked else 0,
        results=list(inp.get("results", [])) if asked else [],
        final=bool(inp.get("final", False)) if asked else False,
        turn_index=int(inp.get("turn_index", 0)) if asked else 0,
        fragments=list(inp.get("fragments", [])) if asked else [],
        driver_command=inp.get("driver_command") if asked else None,
        ticket=inp.get("history_ref") if asked else None,
    )


async def driver_command_step(
    driver: Responder, request: StepRequest
) -> AsyncIterator[PromptComposed | ModelReply]:
    text = str(request.driver_command)
    yield PromptComposed(
        text=text,
        fragment_seqs=(),
        total_tokens=count_tokens(text),
        strategy=PROMPT_STRATEGY_MODEL_INPUT,
        system="",
    )
    reply = await driver.respond(ModelRequest(prompt=text))
    yield ModelReply(
        text=reply.text,
        stop_reason=StopReason.END_TURN,
        usage=usage_of(reply.usage),
        turn_index=request.turn_index,
        step=0,
    )


def history_read(ticket: Any, imported_turns: list[list[dict[str, Any]]]) -> list[dict[str, Any]]:
    if not ticket:
        return []
    from_seq = int(ticket["from_seq"])
    imported: list[dict[str, Any]] = []
    if from_seq < 0:
        imported = [env for turn in imported_turns for env in turn if env["seq"] >= from_seq]
        from_seq = int(ticket.get("live_from_seq", 0))
    return imported + [
        env
        for env in read_range(own_record(), from_seq, ticket["to_seq"], resolve_blobs=True)
        if env.get("kind") in TURN_EVENT_KINDS
    ]


async def drain_notices(
    config: SessionConfig, notices: list[str]
) -> AsyncIterator[BackgroundTaskEnded | TopologyRunEnded]:
    if not config.session_id:
        return
    for n in config.tasks.drain_ended(config.session_id) if config.tasks is not None else ():
        ended = BackgroundTaskEnded(
            task_id=str(n["task_id"]),
            command=str(n["command"]),
            status=str(n["status"]),
            exit=n["exit"],
            stopped_because=n["stopped_because"],
            runtime_s=float(n["runtime_s"]),
            stdout_tail=str(n["stdout_tail"]),
            stderr_tail=str(n["stderr_tail"]),
        )
        yield ended
        notices.append(background_notice(ended))
    for run_ended in (
        config.runs.drain_ended(ParentLink(config.session_id)) if config.runs is not None else ()
    ):
        yield run_ended
        notices.append(run_notice(run_ended))


def wrap_up_reason_of(results: list[dict[str, Any]], final: bool) -> str | None:
    trailing_fails = 0
    for r in reversed(results):
        if r.get("ok", True):
            break
        trailing_fails += 1
    if final:
        return "budget reached"
    if trailing_fails >= MAX_CONSECUTIVE_FAILS:
        return f"tool failed {trailing_fails} times in a row"
    return None


def compaction_line(
    ticket: Any, cleared_through: int | None, system_text: str, prompt_text: str
) -> TranscriptCompacted | None:
    if not (ticket and ticket.get("changed", bool(ticket.get("dropped")))):
        return None
    dropped = ticket.get("dropped")
    return TranscriptCompacted(
        strategy=COMPACTION_ROLLING_WINDOW if dropped else COMPACTION_TOOL_OUTPUT_CLEARED,
        dropped_seq_range=(int(dropped[0]), int(dropped[1])) if dropped else None,
        cleared_through_seq=cleared_through,
        kept_seq_start=int(ticket["from_seq"]),
        reason=COMPACTION_REASON_WINDOW_EXCEEDED,
        tokens_before=int(ticket["tokens_before"]),
        tokens_after=int(
            ticket.get("tokens_after", count_tokens(system_text) + count_tokens(prompt_text))
        ),
        token_scale=float(ticket.get("scale", 1.0)),
    )


def step_prompt(
    prompt_text: str,
    results: list[dict[str, Any]],
    wrap_up_reason: str | None,
    config: SessionConfig,
    tool_mode: ToolMode,
) -> str:
    if wrap_up_reason is not None:
        last_error = str(results[-1].get("error", "")) if results else ""
        return (
            f"{prompt_text}\n\n"
            + WRAP_UP_DIRECTIVE.format(reason=wrap_up_reason)
            + (f"\n\nLast error was: {last_error}" if last_error else "")
        )
    if config.script is None and tool_mode == ToolMode.TEXT:
        return (
            f"{prompt_text}\n\nTools you MAY use:\n{describe_suite(config.tools)}\n"
            + JSON_TOOL_CALL_DIRECTIVE
        )
    return prompt_text


async def scripted_step(
    script: list[tuple[str, list[Any]]], request: StepRequest
) -> AsyncIterator[ModelReply | ToolCall]:
    scripted = usage_of(
        ModelUsage(model="script", prompt_tokens=0, completion_tokens=0, wall_ms=0, estimated=True)
    )
    if request.step < len(script):
        tool, arguments = script[request.step]
        yield ModelReply(
            text="",
            stop_reason=StopReason.TOOL_USE,
            usage=scripted,
            turn_index=request.turn_index,
            step=request.step,
        )
        yield ToolCall(
            call_id=f"c{request.step}", tool=tool, args=list(arguments), step=request.step
        )
    else:
        yield ModelReply(
            text=answer_text_from_results(request.results),
            stop_reason=StopReason.END_TURN,
            usage=scripted,
            turn_index=request.turn_index,
            step=request.step,
        )


async def reply_events(
    answer: DriverAnswer, wrap_up_reason: str | None, request: StepRequest
) -> AsyncIterator[Any]:
    for frame in thinking_frames(answer.thinking_text, request.turn_index, request.step):
        yield frame
    usage = usage_of(answer.usage, answer.reported_window, answer.first_call)
    if answer.kind == "tool":
        name, call_arguments = answer.chosen
        yield ModelReply(
            text=answer.beside_call.strip(),
            stop_reason=StopReason.TOOL_USE,
            usage=usage,
            turn_index=request.turn_index,
            step=request.step,
        )
        yield ToolCall(
            call_id=f"c{request.step}", tool=name, args=list(call_arguments), step=request.step
        )
        return
    yield ModelReply(
        text=str(answer.chosen),
        stop_reason=StopReason.WRAP_UP if wrap_up_reason is not None else StopReason.END_TURN,
        usage=usage,
        turn_index=request.turn_index,
        step=request.step,
    )


@dataclass
class PreparedStep:
    prompt: str = ""
    system_text: str = ""
    wrap_up_reason: str | None = None


async def prepare_step(
    config: SessionConfig,
    request: StepRequest,
    system_sources: frozenset[str] | None,
    imported_turns: list[list[dict[str, Any]]],
    tool_mode: ToolMode,
    prepared: PreparedStep,
) -> AsyncIterator[Any]:
    history = history_read(request.ticket, imported_turns)
    notices: list[str] = []
    async for event in drain_notices(config, notices):
        yield event
    prepared.wrap_up_reason = wrap_up_reason_of(request.results, request.final)
    cleared_through = request.ticket.get("cleared_through") if request.ticket else None
    prepared.system_text, prompt_text, fragment_seqs = compose_model_prompt(
        history=history,
        seed=config.seed,
        fragments=request.fragments,
        notices=notices,
        after_message=[],
        system_sources=system_sources,
        cleared_through=cleared_through,
    )
    compacted = compaction_line(request.ticket, cleared_through, prepared.system_text, prompt_text)
    if compacted is not None:
        yield compacted
    prepared.prompt = step_prompt(
        prompt_text, request.results, prepared.wrap_up_reason, config, tool_mode
    )
    yield PromptComposed(
        text=prepared.prompt,
        fragment_seqs=fragment_seqs,
        total_tokens=count_tokens(prepared.system_text) + count_tokens(prepared.prompt),
        strategy=PROMPT_STRATEGY_MODEL_INPUT,
        system=prepared.system_text,
    )


async def answer_step(
    config: SessionConfig, request: StepRequest, prepared: PreparedStep, tool_mode: ToolMode
) -> AsyncIterator[Any]:
    if config.script is not None and prepared.wrap_up_reason is None:
        async for event in scripted_step(config.script, request):
            yield event
        return
    call = DriverCall(
        config,
        prepared.prompt,
        prepared.system_text,
        request.turn_index,
        request.step,
        request.results,
        prepared.wrap_up_reason,
        tool_mode,
    )
    answer = DriverAnswer()
    if prepared.wrap_up_reason is None and tool_mode == ToolMode.NATIVE:
        async for event in native_call(call, answer):
            yield event
    else:
        async for event in text_or_harness_call(call, answer):
            yield event
    async for event in reply_events(answer, prepared.wrap_up_reason, request):
        yield event


def model_factory(
    config: SessionConfig,
    *,
    system_sources: frozenset[str] | None,
    imported_turns: list[list[dict[str, Any]]],
) -> Callable[[], Any]:
    tool_mode = tool_mode_of(config.driver, config.tools, config.mcp)

    async def _model(inp: Any) -> AsyncIterator[Any]:
        request = step_request(inp)
        if request.driver_command:
            async for event in driver_command_step(config.driver, request):
                yield event
            return
        prepared = PreparedStep()
        async for event in prepare_step(
            config, request, system_sources, imported_turns, tool_mode, prepared
        ):
            yield event
        async for event in answer_step(config, request, prepared, tool_mode):
            yield event

    return lambda: _model
