# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session's Predicates: what a Trigger asks of its event and of the session's Views, and what
the policy asks before it pauses the run."""

from __future__ import annotations

from typing import Any

from substrate import Ctx, Predicate
from topologies.session.events import Returned
from topologies.session.events import ToolCallOrigin
from topologies.session.session_vocabulary.kinds import StopReason
from topologies.session.views.projections import RETURNED_TURNS
from topologies.session.views.projections import TURN_STATE
from topologies.session.views.projections import USER_TURNS
from topologies.session.views.turn_state import Phase

type TriggerPredicate = Predicate[Ctx[Any]]


def phase_is(phase: Phase) -> TriggerPredicate:
    return Predicate(lambda context: context[TURN_STATE].phase is phase)


answers_reply: TriggerPredicate = Predicate(
    lambda context: getattr(context.event, "origin", ToolCallOrigin.REPLY) != ToolCallOrigin.MCP
)

turn_open: TriggerPredicate = Predicate(
    lambda context: int(context[RETURNED_TURNS]) < int(context[USER_TURNS])
)

_ends_without_a_tool: TriggerPredicate = Predicate(
    lambda context: getattr(context.event, "stop_reason", "") != StopReason.TOOL_USE
)

final_reply: TriggerPredicate = _ends_without_a_tool & turn_open

turn_has_returned: Predicate[Any] = Predicate(
    lambda context: context.event is not None and context.event.kind == Returned.__name__
)
