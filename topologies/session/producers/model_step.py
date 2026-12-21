# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `model` Producer: one model call of a turn, in the order it writes Events.

A step runs a driver command, or reads the history, drains the notices of ended work, composes the
prompt, then answers from a script, a native call, or a text or harness call, and writes the reply.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from typing import TYPE_CHECKING, Any

from substrate import read_range
from substrate_language_models.model_call import ModelRequest, ModelUsage, Responder
from substrate_language_models.model_capabilities import ToolCallingResponder
from substrate_language_models.token_count import count_tokens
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
from topologies.session.triggers.inputs import HistoryTicket
from topologies.session.triggers.inputs import StepRequest

if TYPE_CHECKING:
    from topologies.session.configuration import SessionConfig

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


class PreparedStep:
    def __init__(
        self,
        *,
        composed: PromptComposed,
        compacted: TranscriptCompacted | None,
        wrap_up_reason: str | None,
    ) -> None:
        self.composed = composed
        self.compacted = compacted
        self.wrap_up_reason = wrap_up_reason


def answer_text_from_results(results: list[dict[str, Any]]) -> str:
    if not results:
        return "no result"
    last = results[-1]
    if not last.get("ok", True):
        return f"stopped: {last.get('error', 'tool failed')}"
    return str(last.get("output", ""))


def tool_mode_of(config: SessionConfig) -> ToolMode:
    if not config.tools:
        return ToolMode.NONE
    if isinstance(config.driver, ToolCallingResponder):
        return ToolMode.NATIVE
    if config.mcp and streams_events(config.driver):
        return ToolMode.MCP
    return ToolMode.TEXT


async def driver_command_step(
    driver: Responder, request: StepRequest
) -> AsyncIterator[PromptComposed | ModelReply]:
    text = request.driver_command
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


def turn_events(from_seq: int, to_seq: int) -> list[dict[str, Any]]:
    return [
        env
        for env in read_range(own_record(), from_seq, to_seq, resolve_blobs=True)
        if env.get("kind") in TURN_EVENT_KINDS
    ]


def history_read(
    ticket: HistoryTicket | None, imported_turns: list[list[dict[str, Any]]]
) -> list[dict[str, Any]]:
    if ticket is None:
        return []
    if ticket.from_seq >= 0:
        return turn_events(ticket.from_seq, ticket.to_seq)
    imported = [env for turn in imported_turns for env in turn if env["seq"] >= ticket.from_seq]
    return imported + turn_events(ticket.live_from_seq, ticket.to_seq)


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


def wrap_up_reason_of(request: StepRequest) -> str | None:
    if request.final:
        return "budget reached"
    trailing_fails = 0
    for result in reversed(request.results):
        if result.get("ok", True):
            break
        trailing_fails += 1
    if trailing_fails >= MAX_CONSECUTIVE_FAILS:
        return f"tool failed {trailing_fails} times in a row"
    return None


def compaction_line(ticket: HistoryTicket | None) -> TranscriptCompacted | None:
    if ticket is None or not ticket.changed:
        return None
    return TranscriptCompacted(
        strategy=COMPACTION_ROLLING_WINDOW if ticket.dropped else COMPACTION_TOOL_OUTPUT_CLEARED,
        dropped_seq_range=ticket.dropped,
        cleared_through_seq=ticket.cleared_through,
        kept_seq_start=ticket.from_seq,
        reason=COMPACTION_REASON_WINDOW_EXCEEDED,
        tokens_before=ticket.tokens_before,
        tokens_after=ticket.tokens_after,
        token_scale=ticket.scale,
    )


def step_prompt(
    prompt_text: str,
    results: list[dict[str, Any]],
    wrap_up_reason: str | None,
    config: SessionConfig,
) -> str:
    if wrap_up_reason is not None:
        last_error = str(results[-1].get("error", "")) if results else ""
        return (
            f"{prompt_text}\n\n"
            + WRAP_UP_DIRECTIVE.format(reason=wrap_up_reason)
            + (f"\n\nLast error was: {last_error}" if last_error else "")
        )
    if config.script is None and tool_mode_of(config) == ToolMode.TEXT:
        return (
            f"{prompt_text}\n\nTools you MAY use:\n{describe_suite(config.tools)}\n"
            + JSON_TOOL_CALL_DIRECTIVE
        )
    return prompt_text


def prepared_step(
    config: SessionConfig,
    request: StepRequest,
    history: list[dict[str, Any]],
    notices: list[str],
    system_sources: frozenset[str] | None,
) -> PreparedStep:
    ticket = request.history_ref
    system_text, prompt_text, fragment_seqs = compose_model_prompt(
        history=history,
        seed=config.seed,
        fragments=request.fragments,
        notices=notices,
        system_sources=system_sources,
        cleared_through=None if ticket is None else ticket.cleared_through,
    )
    wrap_up_reason = wrap_up_reason_of(request)
    prompt = step_prompt(prompt_text, request.results, wrap_up_reason, config)
    return PreparedStep(
        composed=PromptComposed(
            text=prompt,
            fragment_seqs=fragment_seqs,
            total_tokens=count_tokens(system_text) + count_tokens(prompt),
            strategy=PROMPT_STRATEGY_MODEL_INPUT,
            system=system_text,
        ),
        compacted=compaction_line(ticket),
        wrap_up_reason=wrap_up_reason,
    )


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


async def answer_step(
    config: SessionConfig, request: StepRequest, prepared: PreparedStep
) -> AsyncIterator[Any]:
    if config.script is not None and prepared.wrap_up_reason is None:
        async for event in scripted_step(config.script, request):
            yield event
        return
    tool_mode = tool_mode_of(config)
    call = DriverCall(
        config,
        prepared.composed.text,
        prepared.composed.system,
        request.turn_index,
        request.step,
        request.results,
        prepared.wrap_up_reason,
        tool_mode,
    )
    answer = DriverAnswer()
    calls_natively = prepared.wrap_up_reason is None and tool_mode == ToolMode.NATIVE
    respond = native_call if calls_natively else text_or_harness_call
    async for frame in respond(call, answer):
        yield frame
    async for reply in reply_events(answer, prepared.wrap_up_reason, request):
        yield reply


def model_factory(
    config: SessionConfig,
    *,
    system_sources: frozenset[str] | None,
    imported_turns: list[list[dict[str, Any]]],
) -> Callable[[], Any]:
    async def _model(request: StepRequest) -> AsyncIterator[Any]:
        if request.driver_command:
            async for spoken in driver_command_step(config.driver, request):
                yield spoken
            return
        history = history_read(request.history_ref, imported_turns)
        notices: list[str] = []
        async for ended in drain_notices(config, notices):
            yield ended
        prepared = prepared_step(config, request, history, notices, system_sources)
        if prepared.compacted is not None:
            yield prepared.compacted
        yield prepared.composed
        async for event in answer_step(config, request, prepared):
            yield event

    return lambda: _model
