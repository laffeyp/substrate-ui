# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session's Triggers, one function each, in the order the topology registers them."""

from __future__ import annotations

from typing import Any

from substrate import (
    Once,
    PerEvent,
    Predicate,
    Producer,
    ProducerCancelled,
    ProducerCompleted,
    ProducerFailed,
    RunStarted,
    Trigger,
)
from topologies.session.language_analysis.producer import language_input
from topologies.session.triggers.ending_message import ends_session
from topologies.session.triggers.ending_message import ends_session_for
from topologies.session.predicates import TriggerPredicate
from topologies.session.predicates import answers_reply
from topologies.session.predicates import final_reply
from topologies.session.predicates import phase_is
from topologies.session.predicates import turn_open
from topologies.session.triggers.inputs import SessionFacts
from topologies.session.triggers.inputs import change_input
from topologies.session.triggers.inputs import continue_input
from topologies.session.triggers.inputs import driver_command_of
from topologies.session.triggers.inputs import first_step_input
from topologies.session.triggers.inputs import is_continued
from topologies.session.triggers.inputs import pending_changes
from topologies.session.triggers.inputs import producer_kind_of
from topologies.session.triggers.inputs import skill_of
from topologies.session.triggers.inputs import step_of
from topologies.session.triggers.inputs import turn_index_of
from topologies.session.triggers.inputs import turn_message
from topologies.session.views.turn_state import Phase
from topologies.session.views.projections import TURN_HISTORY
from topologies.session.views.projections import USER_TURNS
from topologies.session.events import InterruptRequested
from topologies.session.events import ModelReply
from topologies.session.events import SessionEndRequested
from topologies.session.events import ToolCall
from topologies.session.events import ToolResult
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import ReturnReason
from topologies.session.session_vocabulary.kinds import SessionEndReason
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionTriggerId

Starter = Producer[Any, Any]
SESSION_ENDERS = (SessionEndReason.DAEMON_SHUTDOWN, SessionEndReason.CALLER_STOP)

continues_a_session: TriggerPredicate = Predicate(
    lambda context: is_continued(turn_message(context))
)
has_had_a_turn: TriggerPredicate = Predicate(lambda context: int(context[USER_TURNS]) > 0)
names_a_skill: TriggerPredicate = Predicate(
    lambda context: skill_of(turn_message(context)) is not None
)
never: TriggerPredicate = Predicate(lambda _context: False)


def is_about(*kinds: SessionProducerKind) -> TriggerPredicate:
    return Predicate(lambda context: producer_kind_of(context) in kinds)


def changes_settings(facts: SessionFacts) -> TriggerPredicate:
    return Predicate(lambda context: bool(pending_changes(context, facts)))


def answers_the_last_step(turn_max_steps: int) -> TriggerPredicate:
    return Predicate(lambda context: step_of(context) + 1 >= turn_max_steps)


def session_started_trigger(session_started: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=RunStarted,
        start=session_started,
        input=lambda c: {},
        name=SessionProducerKind.SESSION_STARTED,
        policy=PerEvent(),
    )


def session_prompt_change_trigger(
    session_prompt: Starter, facts: SessionFacts
) -> Trigger[Any, Any]:
    return Trigger(
        on=UserMessage,
        start=session_prompt,
        when=~continues_a_session & changes_settings(facts),
        input=lambda c: change_input(c, facts),
        name=SessionTriggerId.SESSION_PROMPT_ON_USER_MESSAGE_CHANGE,
        policy=PerEvent(),
    )


def first_message_trigger(first_message: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=(ProducerCompleted, ProducerFailed),
        start=first_message,
        when=is_about(SessionProducerKind.SESSION_PROMPT) & ~has_had_a_turn,
        input=lambda c: {},
        name=SessionTriggerId.FIRST_MESSAGE_ON_SESSION_PROMPT,
        policy=Once(),
    )


def skill_on_message_trigger(skill_fragment: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=UserMessage,
        start=skill_fragment,
        when=names_a_skill & ~changes_settings(facts),
        input=lambda c: {"name": skill_of(turn_message(c))},
        name=SessionTriggerId.SKILL_FRAGMENT_ON_USER_MESSAGE,
        policy=PerEvent(),
    )


def skill_on_prompt_trigger(skill_fragment: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=(ProducerCompleted, ProducerFailed),
        start=skill_fragment,
        when=(
            is_about(SessionProducerKind.SESSION_PROMPT)
            & phase_is(Phase.SESSION_PROMPT)
            & has_had_a_turn
            & names_a_skill
        ),
        input=lambda c: {"name": skill_of(turn_message(c))},
        name=SessionTriggerId.SKILL_FRAGMENT_ON_SESSION_PROMPT_CHANGE,
        policy=PerEvent(),
    )


def model_on_prompt_trigger(model: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=(ProducerCompleted, ProducerFailed),
        start=model,
        when=(
            is_about(SessionProducerKind.SESSION_PROMPT)
            & phase_is(Phase.SESSION_PROMPT)
            & has_had_a_turn
            & ~names_a_skill
            & ~ends_session(facts.config.max_turns)
        ),
        input=lambda c: first_step_input(c, facts, driver_command_of(turn_message(c))),
        name=SessionTriggerId.MODEL_ON_SESSION_PROMPT_CHANGE,
        policy=PerEvent(),
    )


def model_on_skill_trigger(model: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=(ProducerCompleted, ProducerFailed),
        start=model,
        when=(
            is_about(SessionProducerKind.SKILL_FRAGMENT)
            & phase_is(Phase.SKILL_FRAGMENT)
            & ~ends_session(facts.config.max_turns)
        ),
        input=lambda c: first_step_input(c, facts),
        name=SessionTriggerId.MODEL_ON_SKILL_FRAGMENT,
        policy=PerEvent(),
    )


def tool_on_call_trigger(tool: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=ToolCall,
        start=tool,
        input=lambda c: {
            "call_id": c.event.call_id,
            "tool": c.event.tool,
            "args": list(c.event.args),
            "step": int(c.event.step),
            "origin": c.event.origin,
        },
        name=SessionTriggerId.TOOL_ON_TOOL_CALL,
        policy=PerEvent(),
    )


def model_on_result_trigger(
    model: Starter, facts: SessionFacts, turn_max_steps: int
) -> Trigger[Any, Any]:
    return Trigger(
        on=ToolResult,
        start=model,
        when=answers_reply & ~answers_the_last_step(turn_max_steps),
        input=lambda c: continue_input(c, facts, final=False),
        name=SessionTriggerId.MODEL_ON_TOOL_RESULT,
        policy=PerEvent(),
    )


def wrap_up_on_result_trigger(
    model: Starter, facts: SessionFacts, turn_max_steps: int
) -> Trigger[Any, Any]:
    return Trigger(
        on=ToolResult,
        start=model,
        when=answers_reply & answers_the_last_step(turn_max_steps),
        input=lambda c: continue_input(c, facts, final=True),
        name=SessionTriggerId.MODEL_WRAP_UP_ON_TOOL_RESULT,
        policy=PerEvent(),
    )


def language_on_reply_trigger(language: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=ModelReply,
        start=language,
        when=final_reply,
        input=lambda c: language_input(turn_index_of(c), c[TURN_HISTORY].turns[-1][0], int(c.seq)),
        name=SessionTriggerId.LANGUAGE_ON_REPLY,
        policy=PerEvent(),
    )


def return_on_language_trigger(return_producer: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=(ProducerCompleted, ProducerFailed),
        start=return_producer,
        when=is_about(SessionProducerKind.LANGUAGE) & phase_is(Phase.LANGUAGE),
        input=lambda c: {"turn_index": turn_index_of(c), "reason": ReturnReason.REPLIED},
        name=SessionTriggerId.RETURN_ON_LANGUAGE,
        policy=PerEvent(),
    )


def return_on_reply_trigger(
    return_producer: Starter, *, awaits_language: bool
) -> Trigger[Any, Any]:
    return Trigger(
        on=ModelReply,
        start=return_producer,
        when=never if awaits_language else final_reply,
        input=lambda c: {"turn_index": turn_index_of(c), "reason": ReturnReason.REPLIED},
        name=SessionTriggerId.RETURN_ON_REPLY,
        policy=PerEvent(),
    )


def return_on_model_error_trigger(return_producer: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=ProducerFailed,
        start=return_producer,
        when=is_about(SessionProducerKind.MODEL) & turn_open,
        input=lambda c: {
            "turn_index": turn_index_of(c),
            "reason": ReturnReason.MODEL_ERROR,
            "detail": str(getattr(c.event, "error", "") or ""),
        },
        name=SessionTriggerId.RETURN_ON_MODEL_ERROR,
        policy=PerEvent(),
    )


def return_on_interrupt_trigger(return_producer: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=ProducerCancelled,
        start=return_producer,
        when=is_about(SessionProducerKind.MODEL, SessionProducerKind.TOOL) & turn_open,
        input=lambda c: {"turn_index": turn_index_of(c), "reason": ReturnReason.INTERRUPTED},
        name=SessionTriggerId.RETURN_ON_INTERRUPT,
        policy=PerEvent(),
    )


def model_on_message_trigger(model: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=UserMessage,
        start=model,
        when=(
            ~continues_a_session
            & ~names_a_skill
            & ~changes_settings(facts)
            & ~ends_session(facts.config.max_turns)
        ),
        input=lambda c: first_step_input(c, facts, driver_command_of(turn_message(c))),
        name=SessionTriggerId.MODEL_ON_USER_MESSAGE,
        policy=PerEvent(),
    )


def interrupt_fragment_trigger(interrupt_fragment: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=InterruptRequested,
        start=interrupt_fragment,
        input=lambda c: {"tier": c.event.tier, "source": c.event.source},
        name=SessionTriggerId.INTERRUPT_FRAGMENT_ON_INTERRUPT_REQUEST,
        policy=PerEvent(),
    )


def end_on_exit_trigger(session_end: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=UserMessage,
        start=session_end,
        when=ends_session_for(SessionEndReason.USER_EXIT, facts.config.max_turns),
        input=lambda c: {
            "reason": SessionEndReason.USER_EXIT,
            "total_turns": turn_index_of(c) + 1,
        },
        name=SessionTriggerId.END_ON_EXIT,
        policy=Once(),
    )


def end_on_turn_cap_trigger(session_end: Starter, facts: SessionFacts) -> Trigger[Any, Any]:
    return Trigger(
        on=UserMessage,
        start=session_end,
        when=ends_session_for(SessionEndReason.TURN_CAP, facts.config.max_turns),
        input=lambda c: {
            "reason": SessionEndReason.TURN_CAP,
            "total_turns": int(c[USER_TURNS]) - 1,
        },
        name=SessionTriggerId.END_ON_TURN_CAP,
        policy=Once(),
    )


def end_on_request_trigger(session_end: Starter) -> Trigger[Any, Any]:
    return Trigger(
        on=SessionEndRequested,
        start=session_end,
        input=lambda c: {
            "reason": (
                SessionEndReason(str(c.event.source))
                if c.event.source in SESSION_ENDERS
                else SessionEndReason.USER_END
            ),
            "total_turns": int(c[USER_TURNS]),
        },
        name=SessionTriggerId.END_ON_END_REQUEST,
        policy=Once(),
    )
