# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The prompt of one model call, built from the seed, the fragments, the turns and the notices.

`compose_model_prompt` gives the text of the system channel and the prompt: the seed and the
fragments by their precedence, the turns that are kept, the current one last, then the notices of
work that ended. The model step adds the directive a call needs, records the text as
`PromptComposed` and sends that text.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from typing import Any, NamedTuple

from topologies.session.prompt_assembly.guidance_bundles.bundles import LEGACY_BUNDLE_NAMES
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import LEVEL_BUNDLES
from topologies.session.prompt_assembly.notices import ended_run_line
from topologies.session.prompt_assembly.notices import ended_task_line
from topologies.session.events import BackgroundTaskEnded
from topologies.session.events import FinalAnswer
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReply
from topologies.session.events import Park
from topologies.session.events import Returned
from topologies.session.events import SessionChanged
from topologies.session.events import ToolCall
from topologies.session.events import ToolResult
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TranscriptCompacted
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import DRIVER_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import StopReason
from topologies.session.session_vocabulary.prompt_sources import SYSTEM_SOURCES
from topologies.session.session_vocabulary.prompt_sources import PromptSource
from topologies.session.session_vocabulary.prompt_sources import parse_prompt_source

KIND_USER_MESSAGE = UserMessage.__name__
KIND_MODEL_REPLY = ModelReply.__name__
KIND_PARK = Park.__name__
KIND_RETURNED = Returned.__name__
KIND_TRANSCRIPT_COMPACTED = TranscriptCompacted.__name__
KIND_TOOL_CALL = ToolCall.__name__
KIND_TOOL_RESULT = ToolResult.__name__
KIND_FINAL_ANSWER = FinalAnswer.__name__
KIND_BACKGROUND_TASK_ENDED = BackgroundTaskEnded.__name__
KIND_TOPOLOGY_RUN_ENDED = TopologyRunEnded.__name__
KIND_SESSION_CHANGED = SessionChanged.__name__
KIND_HARNESS_TOOL_CALL = HarnessToolCall.__name__
KIND_HARNESS_TOOL_RESULT = HarnessToolResult.__name__
TURN_EVENT_KINDS = frozenset(
    {
        KIND_BACKGROUND_TASK_ENDED,
        KIND_TOPOLOGY_RUN_ENDED,
        KIND_SESSION_CHANGED,
        KIND_HARNESS_TOOL_CALL,
        KIND_HARNESS_TOOL_RESULT,
        KIND_USER_MESSAGE,
        KIND_MODEL_REPLY,
        KIND_TOOL_CALL,
        KIND_TOOL_RESULT,
        KIND_FINAL_ANSWER,
        KIND_PARK,
        KIND_RETURNED,
        KIND_TRANSCRIPT_COMPACTED,
    }
)


class PromptHead(NamedTuple):
    system_text: str
    text: str
    reminder: str
    fragment_seqs: tuple[int, ...]


class TurnRender:
    __slots__ = ("harness_tools", "last_reply")

    def __init__(self) -> None:
        self.harness_tools: dict[str, str] = {}
        self.last_reply: str | None = None


def group_by_turn(events: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    turns: list[list[dict[str, Any]]] = []
    for event in events:
        kind = event.get("kind", "")
        if kind == KIND_USER_MESSAGE:
            turns.append([event])
        elif turns and kind in TURN_EVENT_KINDS:
            turns[-1].append(event)
    return turns


_LEVEL_OF: dict[str, str] = {bundle: str(level) for level, bundle in LEVEL_BUNDLES.items()}


def _level_of(bundle: str) -> str | None:
    return _LEVEL_OF.get(LEGACY_BUNDLE_NAMES.get(bundle, bundle))


def session_changed_line(field: str, old: str, new: str) -> str:
    if field == "per_turn":
        return "Environment update: the reminder line beside each message changed."
    old_level, new_level = _level_of(old), _level_of(new)
    if field == "bundle" and old_level and new_level:
        return f"Environment update: guidance changed from {old_level} to {new_level}."
    return f"Environment update: {field} changed from {old or '(none)'} to {new or '(none)'}."


def result_lines(kind: str, payload: Mapping[str, Any], tool: str, seq: int) -> tuple[str, str]:
    ok = payload.get("ok", True)
    if kind == KIND_HARNESS_TOOL_RESULT:
        marker = "HARNESS RESULT"
        output = payload.get("output", "")
    else:
        marker = "RESULT"
        output = payload.get("output") if ok else payload.get("error", "")
    whole = f"{marker if ok else marker + '(fail)'}: {output}"
    placeholder = f"{marker} [cleared: {tool}, seq {seq}, {len(str(output))} chars]"
    return whole, placeholder


def tool_of_result(kind: str, payload: Mapping[str, Any], harness_tools: dict[str, str]) -> str:
    if kind == KIND_TOOL_RESULT:
        return str(payload.get("tool", "?"))
    return harness_tools.get(str(payload.get("call_id", "")), "?")


def keep_harness_tool(payload: Mapping[str, Any], harness_tools: dict[str, str]) -> None:
    harness_tools[str(payload.get("call_id", ""))] = str(payload.get("tool", "?"))


def attachment_lines(attachments: Iterable[object] | None) -> list[str]:
    lines: list[str] = []
    for attachment in attachments or ():
        if not isinstance(attachment, Mapping):
            continue
        lines.append(f"[attached {attachment.get('kind', '?')} {attachment.get('label', '')}]")
        text = str(attachment.get("text") or "")
        if text:
            lines += [text, "[end attached]"]
    return lines


def _message_lines(payload: Mapping[str, Any], _state: TurnRender) -> list[str]:
    text = str(payload.get("assembled_prompt") or payload.get("text", ""))
    return [f"USER: {text}", *attachment_lines(payload.get("attachments"))]


def _change_lines(payload: Mapping[str, Any], _state: TurnRender) -> list[str]:
    field, old, new = (str(payload.get(name, "")) for name in ("field", "old", "new"))
    return [session_changed_line(field, old, new)]


def _reply_lines(payload: Mapping[str, Any], state: TurnRender) -> list[str]:
    if payload.get("stop_reason") == StopReason.TOOL_USE:
        return []
    state.last_reply = str(payload.get("text", ""))
    return [f"MODEL: {state.last_reply}"] if state.last_reply else []


def _call_lines(payload: Mapping[str, Any], _state: TurnRender) -> list[str]:
    return [f"TOOL {payload.get('tool', '?')}: args={payload.get('args', [])}"]


def _harness_call_lines(payload: Mapping[str, Any], state: TurnRender) -> list[str]:
    keep_harness_tool(payload, state.harness_tools)
    return [f"HARNESS TOOL {payload.get('tool', '?')}: args={payload.get('args', {})}"]


def _final_answer_lines(payload: Mapping[str, Any], state: TurnRender) -> list[str]:
    text = str(payload.get("text", ""))
    return [f"FINAL: {text}"] if text != state.last_reply else []


_LINES_OF: dict[str, Callable[[Mapping[str, Any], TurnRender], list[str]]] = {
    KIND_USER_MESSAGE: _message_lines,
    KIND_SESSION_CHANGED: _change_lines,
    KIND_MODEL_REPLY: _reply_lines,
    KIND_TOOL_CALL: _call_lines,
    KIND_HARNESS_TOOL_CALL: _harness_call_lines,
    KIND_BACKGROUND_TASK_ENDED: lambda payload, _state: [ended_task_line(payload)],
    KIND_TOPOLOGY_RUN_ENDED: lambda payload, _state: [ended_run_line(payload)],
    KIND_FINAL_ANSWER: _final_answer_lines,
}


def _result_line(
    event: Mapping[str, Any],
    payload: Mapping[str, Any],
    harness_tools: dict[str, str],
    cleared_through: int | None,
) -> str:
    kind, seq = event["kind"], int(event.get("seq", 0))
    tool = tool_of_result(kind, payload, harness_tools)
    whole, placeholder = result_lines(kind, payload, tool, seq)
    is_cleared = cleared_through is not None and seq <= cleared_through
    return placeholder if is_cleared else whole


def event_lines(
    event: Mapping[str, Any],
    state: TurnRender,
    after_user: list[str] | None = None,
    cleared_through: int | None = None,
) -> list[str]:
    payload = event.get("payload") or {}
    kind = event.get("kind", "")
    if not isinstance(payload, Mapping):
        return []
    if kind in (KIND_TOOL_RESULT, KIND_HARNESS_TOOL_RESULT):
        return [_result_line(event, payload, state.harness_tools, cleared_through)]
    if kind not in _LINES_OF:
        return []
    lines = _LINES_OF[kind](payload, state)
    return [*lines, *(after_user or [])] if kind == KIND_USER_MESSAGE else lines


def _turn_index_of(turn: list[dict[str, Any]]) -> int:
    payload = turn[0].get("payload") or {}
    return int(payload.get("turn_index", 0)) if isinstance(payload, Mapping) else 0


def transcript_header(first_turn: list[dict[str, Any]], last_turn: list[dict[str, Any]]) -> str:
    return f"[transcript: turns {_turn_index_of(first_turn)}..{_turn_index_of(last_turn)}]"


def render_turns(
    kept_turns: list[list[dict[str, Any]]],
    after_current_user: list[str] | None = None,
    cleared_through: int | None = None,
) -> list[str]:
    if not kept_turns:
        return []
    lines = [transcript_header(kept_turns[0], kept_turns[-1])]
    state = TurnRender()
    for number, turn in enumerate(kept_turns, start=1):
        state.last_reply = None
        beside = after_current_user if number == len(kept_turns) else None
        for event in turn:
            lines.extend(event_lines(event, state, beside, cleared_through))
    return lines


def is_driver_turn(turn: list[dict[str, Any]]) -> bool:
    payload = (turn[0].get("payload") or {}) if turn else {}
    return isinstance(payload, Mapping) and payload.get("slash_source") == DRIVER_SLASH_SOURCE


def _texts_by_precedence(fragments: list[tuple[int, dict[str, Any]]]) -> list[str]:
    ordered = sorted(
        fragments, key=lambda numbered: (int(numbered[1].get("precedence", 0)), numbered[0])
    )
    return [str(fragment["text"]) for _seq, fragment in ordered]


def head_block(
    seed: str,
    fragments: list[tuple[int, dict[str, Any]]],
    system_sources: frozenset[str] | None = None,
) -> PromptHead:
    on_system = SYSTEM_SOURCES if system_sources is None else system_sources
    system: list[tuple[int, dict[str, Any]]] = []
    body: list[tuple[int, dict[str, Any]]] = []
    reminders: list[tuple[int, dict[str, Any]]] = []
    for seq, fragment in fragments:
        source = parse_prompt_source(str(fragment.get("source", "")))
        if not str(fragment.get("text", "")) or source == PromptSource.USER_MESSAGE:
            continue
        if source == PromptSource.PER_TURN:
            reminders.append((seq, fragment))
        elif source in on_system:
            system.append((seq, fragment))
        else:
            body.append((seq, fragment))
    newest = [max(reminders, key=lambda numbered: numbered[0])] if reminders else []
    return PromptHead(
        system_text="\n\n".join(_texts_by_precedence(system)),
        text="\n\n".join([*([seed.rstrip()] if seed else []), *_texts_by_precedence(body)]),
        reminder=str(newest[0][1]["text"]) if newest else "",
        fragment_seqs=tuple(sorted(seq for seq, _fragment in system + body + newest)),
    )


def compose_model_prompt(
    *,
    history: list[dict[str, Any]],
    seed: str,
    fragments: list[tuple[int, dict[str, Any]]],
    notices: list[str] | None = None,
    after_message: list[str] | None = None,
    system_sources: frozenset[str] | None = None,
    cleared_through: int | None = None,
) -> tuple[str, str, tuple[int, ...]]:
    head = head_block(seed, fragments, system_sources)
    beside = ([head.reminder] if head.reminder else []) + list(after_message or [])
    turns = [turn for turn in group_by_turn(history) if not is_driver_turn(turn)]
    blocks = [head.text] if head.text else []
    if turns:
        blocks.append("\n".join(render_turns(turns, beside, cleared_through)))
    else:
        blocks += beside
    blocks += notices or []
    return head.system_text, "\n\n".join(blocks), head.fragment_seqs
