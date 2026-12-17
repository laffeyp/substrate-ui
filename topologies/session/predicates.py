# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Reusable session trigger predicates."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from substrate import Ctx
from substrate.topologies.tool_loop.events import ToolCallOrigin
from topologies.session.views.turn_state import Phase
from topologies.session.views.projections import RETURNED_TURNS
from topologies.session.views.projections import TURN_STATE
from topologies.session.views.projections import USER_TURNS
from topologies.session.session_vocabulary.kinds import StopReason


# NOTE: Yeah, here again, this is the predicates file at the top level of the session topology, and
# there are no predicates in here. These aren't predicates, these are functions. Not related in any
# way to the predicates. In fact, the substrate has a predicate class that should be imported here
# in years, but it's not. So something's quite confused about how the session topology is made from
# core substrate. Do we have the same issue in the examples inside of substrate?
def phase_is(phase: Phase) -> Callable[[Ctx[Any]], bool]:
    return lambda c: c[TURN_STATE].phase is phase


def answers_reply(c: Ctx[Any]) -> bool:
    return getattr(c.event, "origin", ToolCallOrigin.REPLY) != ToolCallOrigin.MCP


def turn_open(c: Ctx[Any]) -> bool:
    return int(c[RETURNED_TURNS]) < int(c[USER_TURNS])


def final_reply(c: Ctx[Any]) -> bool:
    return getattr(c.event, "stop_reason", "") != StopReason.TOOL_USE and turn_open(c)
