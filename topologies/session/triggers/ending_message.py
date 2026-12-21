# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The message that ends a session: why it does, and the Predicates that ask."""

from __future__ import annotations

from typing import Any

from substrate import Ctx, Predicate
from topologies.session.predicates import TriggerPredicate
from topologies.session.triggers.inputs import field_of
from topologies.session.triggers.inputs import is_continued
from topologies.session.triggers.inputs import turn_message
from topologies.session.views.projections import USER_TURNS
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import END_ON_EXIT_SENTINEL
from topologies.session.session_vocabulary.kinds import SessionEndReason


def ending_reason(context: Ctx[Any], max_turns: int) -> SessionEndReason | None:
    message = context.event if isinstance(context.event, UserMessage) else turn_message(context)
    if is_continued(message):
        return None
    if str(field_of(message, "text", "")).strip() == END_ON_EXIT_SENTINEL:
        return SessionEndReason.USER_EXIT
    if int(context[USER_TURNS]) > max_turns:
        return SessionEndReason.TURN_CAP
    return None


def ends_session(max_turns: int) -> TriggerPredicate:
    return Predicate(lambda context: ending_reason(context, max_turns) is not None)


def ends_session_for(reason: SessionEndReason, max_turns: int) -> TriggerPredicate:
    return Predicate(lambda context: ending_reason(context, max_turns) is reason)
