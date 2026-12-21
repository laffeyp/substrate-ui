# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Triggers of a session, one function for each, and the facts they are built from."""

from topologies.session.triggers.factories import (
    end_on_exit_trigger,
    end_on_request_trigger,
    end_on_turn_cap_trigger,
    first_message_trigger,
    interrupt_fragment_trigger,
    language_on_reply_trigger,
    model_on_message_trigger,
    model_on_prompt_trigger,
    model_on_result_trigger,
    model_on_skill_trigger,
    return_on_interrupt_trigger,
    return_on_language_trigger,
    return_on_model_error_trigger,
    return_on_reply_trigger,
    session_prompt_change_trigger,
    session_started_trigger,
    skill_on_message_trigger,
    skill_on_prompt_trigger,
    tool_on_call_trigger,
    wrap_up_on_result_trigger,
)
from topologies.session.triggers.inputs import SessionFacts, session_facts

__all__ = [
    "SessionFacts",
    "end_on_exit_trigger",
    "end_on_request_trigger",
    "end_on_turn_cap_trigger",
    "first_message_trigger",
    "interrupt_fragment_trigger",
    "language_on_reply_trigger",
    "model_on_message_trigger",
    "model_on_prompt_trigger",
    "model_on_result_trigger",
    "model_on_skill_trigger",
    "return_on_interrupt_trigger",
    "return_on_language_trigger",
    "return_on_model_error_trigger",
    "return_on_reply_trigger",
    "session_facts",
    "session_prompt_change_trigger",
    "session_started_trigger",
    "skill_on_message_trigger",
    "skill_on_prompt_trigger",
    "tool_on_call_trigger",
    "wrap_up_on_result_trigger",
]
