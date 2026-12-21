# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Session topology: the daily-driver tool loop, paused between turns.

`session_topology` registers a session's Producers and Triggers in a fixed order and sets its
termination: `any_of(pause_await_input(on Returned, resume_condition="UserMessage"),
finalise_on("SessionEnded"))`. A policy with an `all_completed` member is refused: a paused
Producer's ProducerStarted has no durable end, so a pausable topology on `all_completed` hangs on
resume.
"""

from __future__ import annotations

from typing import Any

from substrate import Initial, Topology, Trigger
from topologies.session.events import SESSION_EXTERNAL
from topologies.session.topology_configuration import SessionConfig
from topologies.session.session_records.current_record import own_record
from topologies.session.producers.registrations import SessionProducers
from topologies.session.producers.registrations import session_producers
from topologies.session.build_and_review_runs.topology_fragment import compose_run
from topologies.session.build_and_review_runs.run_specification import (
    first_message as run_first_message,
)
from topologies.session.triggers.inputs import SessionFacts
from topologies.session.triggers.inputs import session_facts
from topologies.session.triggers.factories import end_on_exit_trigger
from topologies.session.triggers.factories import end_on_request_trigger
from topologies.session.triggers.factories import end_on_turn_cap_trigger
from topologies.session.triggers.factories import first_message_trigger
from topologies.session.triggers.factories import interrupt_fragment_trigger
from topologies.session.triggers.factories import language_on_reply_trigger
from topologies.session.triggers.factories import model_on_message_trigger
from topologies.session.triggers.factories import model_on_prompt_trigger
from topologies.session.triggers.factories import model_on_result_trigger
from topologies.session.triggers.factories import model_on_skill_trigger
from topologies.session.triggers.factories import return_on_interrupt_trigger
from topologies.session.triggers.factories import return_on_language_trigger
from topologies.session.triggers.factories import return_on_model_error_trigger
from topologies.session.triggers.factories import return_on_reply_trigger
from topologies.session.triggers.factories import session_prompt_change_trigger
from topologies.session.triggers.factories import session_started_trigger
from topologies.session.triggers.factories import skill_on_message_trigger
from topologies.session.triggers.factories import skill_on_prompt_trigger
from topologies.session.triggers.factories import tool_on_call_trigger
from topologies.session.triggers.factories import wrap_up_on_result_trigger
from topologies.session.views.projections import SESSION_VIEWS
from topologies.session.termination import refuse_all_completed
from topologies.session.termination import session_termination
from topologies.session.events import UserMessage


def session_triggers(
    config: SessionConfig, facts: SessionFacts, p: SessionProducers
) -> list[Trigger[Any, Any]]:
    triggers: list[Trigger[Any, Any]] = [
        session_started_trigger(p.session_started),
        session_prompt_change_trigger(p.session_prompt, facts),
    ]
    if p.first_message is not None:
        triggers.append(first_message_trigger(p.first_message))
    triggers += [
        skill_on_message_trigger(p.skill_fragment, facts),
        skill_on_prompt_trigger(p.skill_fragment),
        model_on_prompt_trigger(p.model, facts),
        model_on_skill_trigger(p.model, facts),
        tool_on_call_trigger(p.tool),
        model_on_result_trigger(p.model, facts, config.turn_max_steps),
        wrap_up_on_result_trigger(p.model, facts, config.turn_max_steps),
    ]
    if config.language and p.language is not None:
        triggers += [language_on_reply_trigger(p.language), return_on_language_trigger(p.returned)]
    triggers += [
        return_on_reply_trigger(p.returned, awaits_language=config.language),
        return_on_model_error_trigger(p.returned),
        return_on_interrupt_trigger(p.returned),
        model_on_message_trigger(p.model, facts),
        interrupt_fragment_trigger(p.interrupt_fragment),
        end_on_exit_trigger(p.session_end, facts),
        end_on_turn_cap_trigger(p.session_end, facts),
        end_on_request_trigger(p.session_end),
    ]
    return triggers


def first_message_of(config: SessionConfig) -> UserMessage | None:
    if config.run is None:
        return config.first_turn_user_message
    if config.first_turn_user_message is not None:
        raise ValueError("a run session's first message comes from its topology")
    return run_first_message(config.run)


# NOTE:  Here, why is the definition of a topology a function inside this class? Why is it a
# function that returns a topology? What is best practices here, right? Should we be using the
# build? Is it easier to use the builder syntax to build the session topology? Is that actually what
# we should have used? Because with classes, obviously the way is that you create a class that
# extends the topology class, that is like session topology, extends topology. Or something similar.
# I'm not sure of the exact conventions in Python..... But then does the builder way actually make
# more sense here or no? Right? Do you actually want to subclass every kind of, every single part of
# the topology? Or do you want to just build it with your own parameters? What is actually the best
# model for working here in Substrate UI? What's the best way for the substrate library to work?
def session_topology(config: SessionConfig) -> Topology:
    first_message = first_message_of(config)
    facts = session_facts(config)
    producers = session_producers(config, facts, first_message)
    registered = producers.registered()
    triggers = session_triggers(config, facts, producers)
    if config.run is not None:
        run_fragment = compose_run(config.run, own_record=own_record)
        registered.extend(run_fragment.producers)
        triggers.extend(run_fragment.triggers)
    termination = session_termination(config)
    refuse_all_completed(termination)
    return Topology(
        producers=tuple(registered),
        views=SESSION_VIEWS,
        triggers=tuple(triggers),
        initial=(Initial(producers.session_prompt, {}),),
        termination=termination,
        baseline=config.baseline or {},
        external=SESSION_EXTERNAL,
    )


__all__ = ["session_topology"]
