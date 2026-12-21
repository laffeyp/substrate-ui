# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a Trigger reads and hands on: a message's slash source and skill, the pending changes, the
prompt input and its history ticket, and the continue input."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from msgspec import Struct

from substrate import Ctx
from substrate_language_models.command_line.stream_parsers import CLAUDE_STREAM_JSON
from substrate_language_models.model_capabilities import StreamingResponder, ToolCallingResponder
from substrate_language_models.token_count import CLAUDE_FACTOR, count_tokens
from substrate_tools.tool_arguments import ollama_tools
from topologies.session.prompt_assembly.continued_session import continued_turns
from topologies.session.prompt_assembly.fragments import resolve_per_turn
from topologies.session.prompt_assembly.history_window import measured_scale
from topologies.session.prompt_assembly.history_window import output_savings
from topologies.session.prompt_assembly.history_window import plan_history
from topologies.session.prompt_assembly.history_window import turn_cost
from topologies.session.prompt_assembly.model_prompt import head_block
from topologies.session.model_drivers.response_execution import streams_events
from topologies.session.views.projections import FRAGMENT_COHORT
from topologies.session.views.projections import RESULTS
from topologies.session.views.projections import SESSION_SETTINGS
from topologies.session.views.projections import TURN_HISTORY
from topologies.session.views.projections import USER_MESSAGES
from topologies.session.views.projections import USER_TURNS
from topologies.session.views.projections import HistoryState
from topologies.session.session_vocabulary.controls import SESSION_CHANGE_FIELDS
from topologies.session.session_vocabulary.controls import Control
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import DRIVER_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import SKILL_SLASH_PREFIX
from topologies.session.session_vocabulary.prompt_sources import CACHE_LAYOUT_SOURCES
from topologies.session.session_vocabulary.prompt_sources import SYSTEM_SOURCES
from topologies.session.session_vocabulary.prompt_sources import PromptSource

if TYPE_CHECKING:
    from topologies.session.configuration import SessionConfig

REWRITTEN_ON_CHANGE: dict[str, tuple[str, ...]] = {
    "bundle": ("bundle_style", "bundle_methodology", "per_turn"),
    "per_turn": ("per_turn",),
    **{control: (PromptSource.CONTROL,) for control in Control},
}

type PlannedTurn = tuple[int, int, list[tuple[int, int]]]
type NumberedFragment = tuple[int, dict[str, Any]]


class HistoryTicket(Struct, frozen=True):
    from_seq: int
    live_from_seq: int
    to_seq: int
    dropped: tuple[int, int] | None
    cleared_through: int | None
    tokens_before: int
    tokens_after: int
    scale: float
    changed: bool


class StepRequest(Struct, frozen=True, omit_defaults=True):
    step: int
    results: list[dict[str, Any]]
    final: bool
    turn_index: int
    fragments: list[tuple[int, dict[str, Any]]]
    history_ref: HistoryTicket | None
    driver_command: str = ""


@dataclass(frozen=True)
class SessionFacts:
    config: SessionConfig
    system_sources: frozenset[str] | None
    imported_turns: list[list[dict[str, Any]]]
    continued_plan: list[tuple[int, int, list[tuple[int, int]]]]
    resolved_per_turn: str
    current_settings: dict[str, str]
    harness_driver: bool
    claude_driver: bool
    tool_list_tokens: int


def tool_list_tokens(config: SessionConfig) -> int:
    if not config.tools or not isinstance(config.driver, ToolCallingResponder):
        return 0
    return count_tokens(json.dumps(ollama_tools(config.tools)))


def session_facts(config: SessionConfig) -> SessionFacts:
    imported_turns = continued_turns(config.continued_session)
    try:
        resolved_per_turn = resolve_per_turn(config.per_turn, config.bundle)[0]
    except Exception:  # noqa: BLE001 — a bad bundle is reported by session_prompt, not here
        resolved_per_turn = config.per_turn
    current_settings: dict[str, str] = {
        "driver": config.driver_name,
        "bundle": config.bundle or "",
        "per_turn": resolved_per_turn,
    }
    if config.baseline and config.baseline.get("date"):
        current_settings["date"] = str(config.baseline["date"])
    if config.length is not None:
        current_settings[Control.LENGTH] = config.length
    if config.tone is not None:
        current_settings[Control.TONE] = config.tone
    if config.handoff is not None:
        current_settings[Control.HANDOFF] = config.handoff
    return SessionFacts(
        config=config,
        system_sources=(
            frozenset(SYSTEM_SOURCES | CACHE_LAYOUT_SOURCES) if config.cache_layout else None
        ),
        imported_turns=imported_turns,
        continued_plan=[(t[0]["seq"], turn_cost(t), output_savings(t)) for t in imported_turns],
        resolved_per_turn=resolved_per_turn,
        current_settings=current_settings,
        harness_driver=streams_events(config.driver),
        claude_driver=(
            isinstance(config.driver, StreamingResponder)
            and config.driver.stream_format == CLAUDE_STREAM_JSON
        ),
        tool_list_tokens=tool_list_tokens(config),
    )


def field_of(message: Any, field: str, default: Any) -> Any:
    if isinstance(message, dict):
        return message.get(field, default)
    value = getattr(message, field, default)
    return default if value is None else value


def slash_source_of(message: Any) -> str:
    return str(field_of(message, "slash_source", "") or "")


def is_continued(message: Any) -> bool:
    return slash_source_of(message) == CONTINUED_SLASH_SOURCE


def skill_of(message: Any) -> str | None:
    source = slash_source_of(message)
    return source[len(SKILL_SLASH_PREFIX) :] if source.startswith(SKILL_SLASH_PREFIX) else None


def driver_command_of(message: Any) -> dict[str, str]:
    if slash_source_of(message) == DRIVER_SLASH_SOURCE:
        return {"driver_command": str(field_of(message, "text", ""))}
    return {}


def step_of(c: Ctx[Any]) -> int:
    return int(getattr(c.event, "step", 0) or 0)


def turn_index_of(c: Ctx[Any]) -> int:
    return max(int(c[USER_TURNS]) - 1, 0)


def turn_message(c: Ctx[Any]) -> dict[str, Any]:
    messages = c[USER_MESSAGES]
    return dict(messages[-1]) if messages else {}


def producer_kind_of(c: Ctx[Any]) -> str | None:
    reference = getattr(c.event, "producer", None)
    return reference.kind if reference is not None else None


def pending_changes(c: Ctx[Any], facts: SessionFacts) -> list[dict[str, str]]:
    recorded = c[SESSION_SETTINGS]
    return [
        {"field": str(f), "old": recorded[f], "new": facts.current_settings[f]}
        for f in SESSION_CHANGE_FIELDS
        if f in recorded
        and f in facts.current_settings
        and recorded[f] != facts.current_settings[f]
    ]


def change_input(c: Ctx[Any], facts: SessionFacts) -> dict[str, Any]:
    changes = pending_changes(c, facts)
    return {
        "changes": changes,
        "only": sorted(
            {str(source) for ch in changes for source in REWRITTEN_ON_CHANGE.get(ch["field"], ())}
        ),
        "generation": int(c.seq),
    }


def history_scale(facts: SessionFacts, state: HistoryState) -> float:
    if facts.claude_driver:
        return CLAUDE_FACTOR
    if facts.harness_driver:
        return state.first_call_scale or 1.0
    return measured_scale(state.reported_tokens, state.counted_tokens + facts.tool_list_tokens)


def continues_another_session(facts: SessionFacts, fragments: list[NumberedFragment]) -> bool:
    return bool(facts.imported_turns) and any(
        fragment.get("source") == PromptSource.CONTINUED_SESSION and fragment.get("text")
        for _seq, fragment in fragments
    )


def head_tokens(facts: SessionFacts, fragments: list[NumberedFragment], scale: float) -> int:
    system_text, head_text, reminder, _seqs = head_block(
        facts.config.seed, fragments, facts.system_sources
    )
    counted = sum(count_tokens(text) for text in (system_text, head_text, reminder))
    return int((counted + facts.tool_list_tokens) * scale)


def history_ticket(
    facts: SessionFacts,
    state: HistoryState,
    imported: list[PlannedTurn],
    fragments: list[NumberedFragment],
    to_seq: int,
) -> HistoryTicket:
    scale = history_scale(facts, state)
    turns = imported + [(first, cost, savings) for first, _last, cost, savings in state.turns]
    plan = plan_history(
        turns,
        head_tokens(facts, fragments, scale),
        state.window or facts.config.driver_context_tokens,
        facts.config.driver_headroom_frac,
        state.cleared_through,
        scale,
    )
    kept_from = turns[plan.keep_from][0]
    dropped = (turns[0][0], kept_from - 1) if plan.keep_from > 0 else None
    return HistoryTicket(
        from_seq=kept_from,
        live_from_seq=state.turns[0][0],
        to_seq=to_seq,
        dropped=dropped,
        cleared_through=plan.cleared_through,
        tokens_before=plan.tokens_before,
        tokens_after=plan.tokens_after,
        scale=scale,
        changed=(plan.cleared_through, dropped) != (state.cleared_through, state.dropped),
    )


def prompt_input(
    c: Ctx[Any], facts: SessionFacts
) -> tuple[list[NumberedFragment], HistoryTicket | None]:
    fragments = list(c[FRAGMENT_COHORT])
    state = c[TURN_HISTORY]
    if not state.turns:
        return fragments, None
    if not continues_another_session(facts, fragments):
        return fragments, history_ticket(facts, state, [], fragments, int(c.seq))
    own = [
        (seq, fragment)
        for seq, fragment in fragments
        if fragment.get("source") != PromptSource.CONTINUED_SESSION
    ]
    return own, history_ticket(facts, state, facts.continued_plan, own, int(c.seq))


def first_step_input(c: Ctx[Any], facts: SessionFacts, driver_command: str = "") -> StepRequest:
    fragments, ticket = prompt_input(c, facts)
    return StepRequest(
        step=0,
        results=[],
        final=False,
        turn_index=turn_index_of(c),
        fragments=fragments,
        history_ref=ticket,
        driver_command=driver_command,
    )


def continue_input(c: Ctx[Any], facts: SessionFacts, *, final: bool) -> StepRequest:
    step = step_of(c) + 1
    fragments, ticket = prompt_input(c, facts)
    return StepRequest(
        step=step,
        results=list(c[RESULTS])[-step:],
        final=final,
        turn_index=turn_index_of(c),
        fragments=fragments,
        history_ref=ticket,
    )
