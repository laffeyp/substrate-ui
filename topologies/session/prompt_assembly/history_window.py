# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Plans which turns and which tool outputs of a session fit the budget of the next prompt.

The budget is the model's context window times a headroom, less the head of the prompt. The outputs
of old tool calls are cleared first; if the rest is still too large, the oldest turns are dropped.
The current turn always stays. Sizes are counts of tokens, corrected by what the model reports.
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
from topologies.session.prompt_assembly.model_prompt import keep_harness_tool
from topologies.session.prompt_assembly.model_prompt import result_lines
from topologies.session.prompt_assembly.model_prompt import tool_of_result
from topologies.session.prompt_assembly.model_prompt import transcript_header

KEEP_WHOLE_TOOL_OUTPUTS = 3
_SCALE_MIN, _SCALE_MAX = 1.0, 4.0


def event_saving(event: Mapping[str, Any], tools: dict[str, str]) -> tuple[int, int] | None:
    kind = event.get("kind", "")
    payload = event.get("payload") or {}
    if not isinstance(payload, Mapping):
        return None
    if kind == KIND_HARNESS_TOOL_CALL:
        keep_harness_tool(payload, tools)
        return None
    if kind not in (KIND_TOOL_RESULT, KIND_HARNESS_TOOL_RESULT):
        return None
    seq = int(event.get("seq", 0))
    whole, placeholder = result_lines(kind, payload, tool_of_result(kind, payload, tools), seq)
    return seq, max(count_tokens(whole) - count_tokens(placeholder), 0)


def output_savings(turn: list[dict[str, Any]]) -> list[tuple[int, int]]:
    tools: dict[str, str] = {}
    return [saving for saving in (event_saving(event, tools) for event in turn) if saving]


def event_cost(event: Mapping[str, Any], state: TurnRender) -> int:
    lines = event_lines(event, state)
    return count_tokens("\n" + "\n".join(lines)) if lines else 0


def turn_header_cost(turn: list[dict[str, Any]]) -> int:
    return count_tokens(transcript_header(turn, turn))


def turn_cost(turn: list[dict[str, Any]]) -> int:
    if not turn or is_driver_turn(turn):
        return 0
    state = TurnRender()
    return turn_header_cost(turn) + sum(event_cost(event, state) for event in turn)


def _room_for_history(
    head_tokens: int, driver_context_tokens: int, driver_headroom_frac: float
) -> int:
    return int(driver_context_tokens * driver_headroom_frac) - head_tokens


def plan_window(
    costs: list[int], head_tokens: int, driver_context_tokens: int, driver_headroom_frac: float
) -> int:
    budget = _room_for_history(head_tokens, driver_context_tokens, driver_headroom_frac)
    used = 0
    keep_from = len(costs)
    for index in range(len(costs) - 1, -1, -1):
        if keep_from < len(costs) and used + costs[index] > budget:
            break
        used += costs[index]
        keep_from = index
    return keep_from


class HistoryPlan(NamedTuple):
    keep_from: int
    cleared_through: int | None
    tokens_before: int
    tokens_after: int


class HistorySizes:
    def __init__(self, turns: list[tuple[int, int, list[tuple[int, int]]]], scale: float) -> None:
        self._costs = [cost for _first_seq, cost, _savings in turns]
        self._savings = [savings for _first_seq, _cost, savings in turns]
        self._scale = scale

    def turn_costs(self, cleared_through: int | None) -> list[int]:
        if cleared_through is None:
            return self._costs
        return [
            cost - sum(saved for seq, saved in savings if seq <= cleared_through)
            for cost, savings in zip(self._costs, self._savings, strict=True)
        ]

    def scaled_turn_costs(self, cleared_through: int | None) -> list[int]:
        return [int(cost * self._scale) for cost in self.turn_costs(cleared_through)]

    def total(self, cleared_through: int | None, keep_from: int = 0) -> int:
        return int(sum(self.turn_costs(cleared_through)[keep_from:]) * self._scale)

    def clearable_outputs(self, keep_whole: int) -> list[int]:
        if not self._savings:
            return []
        *earlier, current = [[seq for seq, _saved in savings] for savings in self._savings]
        oldest_of_current = sorted(current)[: max(len(current) - keep_whole, 0)]
        return sorted([*(seq for turn in earlier for seq in turn), *oldest_of_current])


def _cleared_to_fit(
    sizes: HistorySizes, budget: int, cleared_already: int | None, keep_whole: int
) -> int | None:
    cleared = cleared_already
    for kept_outputs in range(max(keep_whole, 1), 0, -1):
        if sizes.total(cleared) <= budget:
            break
        for seq in sizes.clearable_outputs(kept_outputs):
            if cleared is not None and seq <= cleared:
                continue
            cleared = seq
            if sizes.total(cleared) <= budget // 2:
                break
    return cleared


def plan_history(
    turns: list[tuple[int, int, list[tuple[int, int]]]],
    head_tokens: int,
    driver_context_tokens: int,
    driver_headroom_frac: float,
    cleared_already: int | None,
    scale: float = 1.0,
    keep_whole: int = KEEP_WHOLE_TOOL_OUTPUTS,
) -> HistoryPlan:
    sizes = HistorySizes(turns, scale)
    budget = _room_for_history(head_tokens, driver_context_tokens, driver_headroom_frac)
    cleared = _cleared_to_fit(sizes, budget, cleared_already, keep_whole)
    keep_from = 0
    if sizes.total(cleared) > budget:
        keep_from = plan_window(
            sizes.scaled_turn_costs(cleared),
            head_tokens,
            driver_context_tokens,
            driver_headroom_frac,
        )
    return HistoryPlan(
        keep_from=keep_from,
        cleared_through=cleared,
        tokens_before=head_tokens + sizes.total(None),
        tokens_after=head_tokens + sizes.total(cleared, keep_from),
    )


def measured_scale(reported_prompt_tokens: int, estimated_tokens: int) -> float:
    if reported_prompt_tokens <= 0 or estimated_tokens <= 0:
        return 1.0
    return min(max(reported_prompt_tokens / estimated_tokens, _SCALE_MIN), _SCALE_MAX)
