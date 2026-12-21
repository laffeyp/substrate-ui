# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The prompt of one model call, built from the seed, the fragments, the turns and the notices.

`compose_model_prompt` gives the text of the system channel and the prompt: the seed and the
fragments by their precedence, the turns that are kept, the current one last, then the notices of
work that ended. The model step adds the directive a call needs, records the text as
`PromptComposed` and sends that text.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from typing import Any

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


def group_by_turn(events: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    turns: list[list[dict[str, Any]]] = []
    current: list[dict[str, Any]] | None = None
    for env in events:
        kind = env.get("kind", "")
        if kind == KIND_USER_MESSAGE:
            if current is not None:
                turns.append(current)
            current = [env]
            continue
        if current is None:
            continue
        if kind in TURN_EVENT_KINDS:
            current.append(env)
    if current is not None:
        turns.append(current)
    return turns


def session_changed_line(field: str, old: str, new: str) -> str:
    if field == "per_turn":
        return "Environment update: the reminder line beside each message changed."
    if field == "bundle":
        old_level, new_level = _LEVEL_OF.get(_canonical(old)), _LEVEL_OF.get(_canonical(new))
        if old_level and new_level:
            return f"Environment update: guidance changed from {old_level} to {new_level}."
    return f"Environment update: {field} changed from {old or '(none)'} to {new or '(none)'}."


_LEVEL_OF: dict[str, str] = {bundle: str(level) for level, bundle in LEVEL_BUNDLES.items()}


def _canonical(bundle: str) -> str:
    return LEGACY_BUNDLE_NAMES.get(bundle, bundle)


def result_lines(kind: str, payload: Mapping[str, Any], tool: str, seq: int) -> tuple[str, str]:
    ok = payload.get("ok", True)
    if kind == KIND_HARNESS_TOOL_RESULT:
        marker = "HARNESS RESULT"
        out = payload.get("output", "")
    else:
        marker = "RESULT"
        out = payload.get("output") if ok else payload.get("error", "")
    whole = f"{marker if ok else marker + '(fail)'}: {out}"
    placeholder = f"{marker} [cleared: {tool}, seq {seq}, {len(str(out))} chars]"
    return whole, placeholder


def attachment_lines(attachments: Iterable[object] | None) -> list[str]:
    out: list[str] = []
    for a in attachments or ():
        if not isinstance(a, Mapping):
            continue
        out.append(f"[attached {a.get('kind', '?')} {a.get('label', '')}]")
        text = str(a.get("text") or "")
        if text:
            out += [text, "[end attached]"]
    return out


def render_turns(
    kept_turns: list[list[dict[str, Any]]],
    after_current_user: list[str] | None = None,
    cleared_through: int | None = None,
) -> list[str]:
    lines: list[str] = []
    state = TurnRender()
    if kept_turns:
        lines.append(transcript_header(kept_turns[0], kept_turns[-1]))
    for turn_idx, turn in enumerate(kept_turns):
        state.last_reply = None
        beside = after_current_user if turn_idx == len(kept_turns) - 1 else None
        for env in turn:
            lines.extend(event_lines(env, state, beside, cleared_through))
    return lines


class TurnRender:
    __slots__ = ("harness_tools", "last_reply")

    def __init__(self) -> None:
        self.harness_tools: dict[str, str] = {}
        self.last_reply: str | None = None


def transcript_header(first_turn: list[dict[str, Any]], last_turn: list[dict[str, Any]]) -> str:
    first = first_turn[0].get("payload") or {}
    last = last_turn[0].get("payload") or {}
    first_idx = int(first.get("turn_index", 0)) if isinstance(first, Mapping) else 0
    last_idx = int(last.get("turn_index", 0)) if isinstance(last, Mapping) else 0
    return f"[transcript: turns {first_idx}..{last_idx}]"


def event_lines(
    env: Mapping[str, Any],
    state: TurnRender,
    after_user: list[str] | None = None,
    cleared_through: int | None = None,
) -> list[str]:
    payload = env.get("payload") or {}
    kind = env.get("kind", "")
    if not isinstance(payload, Mapping):
        return []
    if kind == KIND_USER_MESSAGE:
        text = str(payload.get("assembled_prompt") or payload.get("text", ""))
        return [f"USER: {text}", *attachment_lines(payload.get("attachments")), *(after_user or [])]
    if kind == KIND_SESSION_CHANGED:
        return [
            session_changed_line(
                str(payload.get("field", "")),
                str(payload.get("old", "")),
                str(payload.get("new", "")),
            )
        ]
    if kind == KIND_MODEL_REPLY:
        if payload.get("stop_reason") == StopReason.TOOL_USE:
            return []
        state.last_reply = str(payload.get("text", ""))
        return [f"MODEL: {state.last_reply}"] if state.last_reply else []
    if kind == KIND_TOOL_CALL:
        return [f"TOOL {payload.get('tool', '?')}: args={payload.get('args', [])}"]
    if kind in (KIND_TOOL_RESULT, KIND_HARNESS_TOOL_RESULT):
        seq = int(env.get("seq", 0))
        tool = (
            str(payload.get("tool", "?"))
            if kind == KIND_TOOL_RESULT
            else state.harness_tools.get(str(payload.get("call_id", "")), "?")
        )
        whole, placeholder = result_lines(kind, payload, tool, seq)
        cleared = cleared_through is not None and seq <= cleared_through
        return [placeholder if cleared else whole]
    if kind == KIND_HARNESS_TOOL_CALL:
        state.harness_tools[str(payload.get("call_id", ""))] = str(payload.get("tool", "?"))
        return [f"HARNESS TOOL {payload.get('tool', '?')}: args={payload.get('args', {})}"]
    if kind == KIND_BACKGROUND_TASK_ENDED:
        return [ended_task_line(payload)]
    if kind == KIND_TOPOLOGY_RUN_ENDED:
        return [ended_run_line(payload)]
    if kind == KIND_FINAL_ANSWER:
        final = str(payload.get("text", ""))
        return [f"FINAL: {final}"] if final != state.last_reply else []
    return []


def is_driver_turn(turn: list[dict[str, Any]]) -> bool:
    payload = (turn[0].get("payload") or {}) if turn else {}
    return isinstance(payload, Mapping) and payload.get("slash_source") == DRIVER_SLASH_SOURCE


def head_block(
    seed: str,
    fragments: list[tuple[int, dict[str, Any]]],
    system_sources: frozenset[str] | None = None,
) -> tuple[str, str, str, tuple[int, ...]]:

    system_parts: list[tuple[int, int, str]] = []
    parts: list[tuple[int, int, str]] = []
    used: list[int] = []
    per_turn: tuple[int, str] | None = None
    for seq, frag in fragments:
        text = str(frag.get("text", ""))
        if not text:
            continue
        source = parse_prompt_source(str(frag.get("source", "")))
        if source == PromptSource.USER_MESSAGE:
            continue
        if source == PromptSource.PER_TURN:
            if per_turn is None or seq > per_turn[0]:
                per_turn = (seq, text)
            continue
        on_system = system_sources if system_sources is not None else SYSTEM_SOURCES
        target = system_parts if source in on_system else parts
        target.append((int(frag.get("precedence", 0)), seq, text))
        used.append(seq)
    if per_turn is not None:
        used.append(per_turn[0])
    system_parts.sort(key=lambda p: (p[0], p[1]))
    parts.sort(key=lambda p: (p[0], p[1]))
    head = [seed.rstrip()] if seed else []
    head += [text for _p, _s, text in parts]
    system = "\n\n".join(text for _p, _s, text in system_parts)
    reminder = per_turn[1] if per_turn is not None else ""
    return system, "\n\n".join(head), reminder, tuple(sorted(used))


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
    system, head_text, reminder, used_seqs = head_block(seed, fragments, system_sources)
    beside = ([reminder] if reminder else []) + list(after_message or [])
    turns = [t for t in group_by_turn(history) if not is_driver_turn(t)]
    blocks = [head_text] if head_text else []
    if turns:
        blocks.append("\n".join(render_turns(turns, beside, cleared_through)))
    else:
        blocks += beside
    blocks += notices or []
    return system, "\n\n".join(blocks), used_seqs
