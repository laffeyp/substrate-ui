# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The history window (rebuilt in K261): which turns and tool outputs fit the budget.

The window keeps the most recent turns whose rendered size fits the budget (driver context x
headroom, minus the fixed head); the current turn always stays. When turns drop, one
`TranscriptCompacted` names the dropped range. Sizes are token counts (`token_count`, § AG, K352);
the driver's own counts for each call are on `ModelReply.usage` (K262).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, NamedTuple

from substrate_language_models.token_count import count_tokens
from topologies.session.prompt_assembly.model_prompt import KIND_HARNESS_TOOL_CALL
from topologies.session.prompt_assembly.model_prompt import KIND_HARNESS_TOOL_RESULT
from topologies.session.prompt_assembly.model_prompt import KIND_TOOL_RESULT
from topologies.session.prompt_assembly.model_prompt import TurnRender
from topologies.session.prompt_assembly.model_prompt import event_lines
from topologies.session.prompt_assembly.model_prompt import is_driver_turn
from topologies.session.prompt_assembly.model_prompt import result_lines
from topologies.session.prompt_assembly.model_prompt import transcript_header

KEEP_WHOLE_TOOL_OUTPUTS = 3
_SCALE_MIN, _SCALE_MAX = 1.0, 4.0


def event_saving(env: Mapping[str, Any], tools: dict[str, str]) -> tuple[int, int] | None:
    kind = env.get("kind", "")
    payload = env.get("payload") or {}
    if not isinstance(payload, Mapping):
        return None
    if kind == KIND_HARNESS_TOOL_CALL:
        tools[str(payload.get("call_id", ""))] = str(payload.get("tool", "?"))
        return None
    if kind not in (KIND_TOOL_RESULT, KIND_HARNESS_TOOL_RESULT):
        return None
    tool = (
        str(payload.get("tool", "?"))
        if kind == KIND_TOOL_RESULT
        else tools.get(str(payload.get("call_id", "")), "?")
    )
    whole, placeholder = result_lines(kind, payload, tool, int(env.get("seq", 0)))
    return int(env.get("seq", 0)), max(count_tokens(whole) - count_tokens(placeholder), 0)


def output_savings(turn: list[dict[str, Any]]) -> list[tuple[int, int]]:
    tools: dict[str, str] = {}
    return [saving for saving in (event_saving(env, tools) for env in turn) if saving]


def event_cost(env: Mapping[str, Any], state: TurnRender) -> int:
    lines = event_lines(env, state)
    return count_tokens("\n" + "\n".join(lines)) if lines else 0


def turn_header_cost(turn: list[dict[str, Any]]) -> int:
    return count_tokens(transcript_header(turn, turn))


def turn_cost(turn: list[dict[str, Any]]) -> int:
    if not turn or is_driver_turn(turn):
        return 0
    state = TurnRender()
    return turn_header_cost(turn) + sum(event_cost(env, state) for env in turn)


def plan_window(
    costs: list[int], head_tokens: int, driver_context_tokens: int, driver_headroom_frac: float
) -> int:
    budget = int(driver_context_tokens * driver_headroom_frac) - head_tokens
    used = 0
    keep_from = len(costs)
    for i in range(len(costs) - 1, -1, -1):
        if keep_from < len(costs) and used + costs[i] > budget:
            break
        used += costs[i]
        keep_from = i
    return keep_from if costs else 0


class HistoryPlan(NamedTuple):
    keep_from: int
    cleared_through: int | None
    tokens_before: int
    tokens_after: int


def plan_history(
    turns: list[tuple[int, int, list[tuple[int, int]]]],
    head_tokens: int,
    driver_context_tokens: int,
    driver_headroom_frac: float,
    prev_cleared: int | None,
    scale: float = 1.0,
    keep_whole: int = KEEP_WHOLE_TOOL_OUTPUTS,
) -> HistoryPlan:
    budget = int(driver_context_tokens * driver_headroom_frac) - head_tokens
    earlier = [s for _f, _c, savings in turns[:-1] for s in savings]
    current = sorted(turns[-1][2]) if turns else []

    def turn_costs(c: int | None) -> list[int]:
        return [
            cost - sum(t for seq, t in savings if c is not None and seq <= c)
            for _f, cost, savings in turns
        ]

    def total(c: int | None, keep_from: int = 0) -> int:
        return int(sum(turn_costs(c)[keep_from:]) * scale)

    cleared = prev_cleared
    for keep in range(max(keep_whole, 1), 0, -1):
        if total(cleared) <= budget:
            break
        clearable = sorted(earlier + current[: max(len(current) - keep, 0)])
        for seq, _t in clearable:
            if cleared is not None and seq <= cleared:
                continue
            cleared = seq
            if total(cleared) <= budget // 2:
                break
    keep_from = 0
    if total(cleared) > budget:
        scaled = [int(c * scale) for c in turn_costs(cleared)]
        keep_from = plan_window(scaled, head_tokens, driver_context_tokens, driver_headroom_frac)
    return HistoryPlan(
        keep_from=keep_from,
        cleared_through=cleared,
        tokens_before=head_tokens + total(None),
        tokens_after=head_tokens + total(cleared, keep_from),
    )


def measured_scale(reported_prompt_tokens: int, estimated_tokens: int) -> float:
    if reported_prompt_tokens <= 0 or estimated_tokens <= 0:
        return 1.0
    return min(max(reported_prompt_tokens / estimated_tokens, _SCALE_MIN), _SCALE_MAX)
