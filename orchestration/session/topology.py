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

from typing import Any, NamedTuple

from substrate import (
    Initial,
    Producer,
    ProducerCancelled,
    ProducerCompleted,
    ProducerFailed,
    RegistrationError,
    RunStarted,
    TerminationPolicy,
    Topology,
    Trigger,
    any_of,
    finalise_on,
    pause_await_input,
)
from substrate.agents.deterministic_responder import DeterministicResponder
from substrate.agents.tool_loop.events import ToolCall, ToolProgress, ToolResult
from substrate.agents.token_count import count_tokens
from orchestration.language.producer import language_producer_factory
from orchestration.prompts.interrupt_fragment import interrupt_fragment_producer_factory
from orchestration.prompts.session_prompt_producer import (
    session_prompt_producer_factory,
    session_prompt_sources,
)
from orchestration.session.config import SessionConfig
from orchestration.session.lifecycle import (
    first_message_factory,
    return_factory,
    session_end_factory,
    session_started_factory,
    tool_state_factory,
)
from orchestration.session.driver_stream import own_record
from orchestration.session.model_step import model_factory
from orchestration.session.run_report import compose_run
from orchestration.session.run_report import first_message as run_first_message
from orchestration.session.trigger_inputs import SessionFacts, session_facts
from orchestration.session.triggers import (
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
from orchestration.session.views import SESSION_VIEWS
from orchestration.skills import skill_fragment_producer_factory
from orchestration.vocabulary.events import (
    BackgroundTaskEnded,
    HarnessToolCall,
    HarnessToolResult,
    InterruptRequested,
    LanguageDrift,
    LanguageProfile,
    ModelReply,
    ModelReplyFragment,
    ModelThinking,
    PromptComposed,
    PromptFragment,
    ReportWritten,
    Returned,
    SessionChanged,
    SessionEnded,
    SessionEndRequested,
    SessionStarted,
    SessionWarning,
    TopologyRunEnded,
    TranscriptCompacted,
    UserMessage,
)
from orchestration.vocabulary.kinds import SessionProducerKind, SessionWarningKind

SESSION_EXTERNAL: tuple[type[Any], ...] = (
    RunStarted,
    ProducerCompleted,
    ProducerFailed,
    ProducerCancelled,
    SessionEndRequested,
    InterruptRequested,
    ToolProgress,
)


class SessionProducers(NamedTuple):
    session_started: Producer[Any, Any]
    model: Producer[Any, Any]
    tool: Producer[Any, Any]
    returned: Producer[Any, Any]
    session_end: Producer[Any, Any]
    session_prompt: Producer[Any, Any]
    first_message: Producer[Any, Any] | None
    interrupt_fragment: Producer[Any, Any]
    skill_fragment: Producer[Any, Any]
    language: Producer[Any, Any] | None

    def registered(self) -> list[Producer[Any, Any]]:
        return [
            *self[:6],
            *([self.first_message] if self.first_message is not None else []),
            self.interrupt_fragment,
            self.skill_fragment,
            *([self.language] if self.language is not None else []),
        ]


def refuse_all_completed(policy: TerminationPolicy) -> None:
    if any(not leaf.resumable for leaf in policy.leaves()):
        raise RegistrationError(
            "session_topology termination policy contains `all_completed` "
            f"(name={policy.name!r}). A pausable topology on all_completed hangs on "
            "resume — the paused Producer's ProducerStarted has no durable end, so "
            "started > ended forever. See kernel/policies.py::all_completed. Compose "
            "with quiescence or threshold_count instead."
        )


def seed_warning_of(config: SessionConfig, facts: SessionFacts) -> SessionWarning | None:
    seed_tokens = count_tokens(config.seed) + count_tokens(facts.resolved_per_turn)
    if seed_tokens <= int(config.driver_context_tokens * config.driver_headroom_frac):
        return None
    return SessionWarning(
        session_id=config.session_id,
        kind=SessionWarningKind.SEED_ALONE_EXCEEDS,
        seed_tokens=seed_tokens,
        driver_context_tokens=config.driver_context_tokens,
    )


def core_producers(config: SessionConfig, facts: SessionFacts) -> tuple[Producer[Any, Any], ...]:
    tool_state = tool_state_factory(config)
    started: Producer[Any, Any] = Producer(
        session_started_factory(config)(),
        (SessionStarted,),
        name=SessionProducerKind.SESSION_STARTED,
        deterministic=True,
    )
    model: Producer[Any, Any] = Producer(
        model_factory(
            config, system_sources=facts.system_sources, imported_turns=facts.imported_turns
        )(),
        (
            ToolCall,
            ModelReply,
            TranscriptCompacted,
            BackgroundTaskEnded,
            TopologyRunEnded,
            PromptComposed,
            HarnessToolCall,
            HarnessToolResult,
            ModelThinking,
            ModelReplyFragment,
        ),
        name=SessionProducerKind.MODEL,
        deterministic=isinstance(config.driver, DeterministicResponder),
    )
    tool: Producer[Any, Any] = Producer(
        tool_state(),
        (ToolResult,),
        name=SessionProducerKind.TOOL,
        deterministic=all(t.deterministic for t in config.tools.values()) if config.tools else True,
        state=tool_state,
    )
    returned: Producer[Any, Any] = Producer(
        return_factory()(), (Returned,), name=SessionProducerKind.RETURN, deterministic=True
    )
    session_end: Producer[Any, Any] = Producer(
        session_end_factory()(),
        (SessionEnded,),
        name=SessionProducerKind.SESSION_END,
        deterministic=True,
    )
    return started, model, tool, returned, session_end


def prompt_producer(config: SessionConfig, facts: SessionFacts) -> Producer[Any, Any]:
    sources = session_prompt_sources(
        role=config.role,
        role_repo_root=config.role_repo_root,
        bundle=config.bundle,
        parent_context=config.parent_context,
        tools=config.tools,
        baseline=config.baseline,
        per_turn=config.per_turn,
        memory=config.memory,
        length=config.length,
        tone=config.tone,
        handoff=config.handoff,
    )
    return Producer(
        session_prompt_producer_factory(
            session_id=config.session_id,
            sources=sources,
            seed_warning=seed_warning_of(config, facts),
            continued_session=config.continued_session,
        )(),
        (
            PromptFragment,
            SessionWarning,
            SessionChanged,
            UserMessage,
            ModelReply,
            HarnessToolCall,
            HarnessToolResult,
        ),
        name=SessionProducerKind.SESSION_PROMPT,
        deterministic=True,
    )


def fragment_producers(
    config: SessionConfig, first_message: UserMessage | None
) -> tuple[
    Producer[Any, Any] | None, Producer[Any, Any], Producer[Any, Any], Producer[Any, Any] | None
]:
    first: Producer[Any, Any] | None = None
    if first_message is not None:
        first = Producer(
            first_message_factory(first_message)(),
            (UserMessage,),
            name=SessionProducerKind.FIRST_MESSAGE,
            deterministic=True,
        )
    interrupt: Producer[Any, Any] = Producer(
        interrupt_fragment_producer_factory()(),
        (PromptFragment,),
        name=SessionProducerKind.INTERRUPT_FRAGMENT,
        deterministic=True,
    )
    skill: Producer[Any, Any] = Producer(
        skill_fragment_producer_factory(
            session_id=config.session_id,
            repo_root=config.role_repo_root,
            model_class=config.model_class,
        )(),
        (PromptFragment, SessionWarning),
        name=SessionProducerKind.SKILL_FRAGMENT,
        deterministic=True,
    )
    language: Producer[Any, Any] | None = None
    if config.language:
        language = Producer(
            language_producer_factory(own_record)(),
            (LanguageProfile, LanguageDrift),
            name=SessionProducerKind.LANGUAGE,
            deterministic=True,
        )
    return first, interrupt, skill, language


def session_producers(
    config: SessionConfig, facts: SessionFacts, first_message: UserMessage | None
) -> SessionProducers:
    started, model, tool, returned, session_end = core_producers(config, facts)
    prompt = prompt_producer(config, facts)
    first, interrupt, skill, language = fragment_producers(config, first_message)
    return SessionProducers(
        started, model, tool, returned, session_end, prompt, first, interrupt, skill, language
    )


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
        return_on_reply_trigger(p.returned, config.language),
        return_on_model_error_trigger(p.returned),
        return_on_interrupt_trigger(p.returned),
        model_on_message_trigger(p.model, facts),
        interrupt_fragment_trigger(p.interrupt_fragment),
        end_on_exit_trigger(p.session_end),
        end_on_turn_cap_trigger(p.session_end, config.max_turns),
        end_on_request_trigger(p.session_end),
    ]
    return triggers


def session_termination(config: SessionConfig) -> TerminationPolicy:
    if config.termination is not None:
        return config.termination
    if config.run is not None:
        return any_of(finalise_on(ReportWritten.__name__), finalise_on(SessionEnded.__name__))
    return any_of(
        pause_await_input(
            when=lambda tctx: tctx.event is not None and tctx.event.kind == Returned.__name__,
            resume_condition=UserMessage.__name__,
        ),
        finalise_on(SessionEnded.__name__),
    )


def first_message_of(config: SessionConfig) -> UserMessage | None:
    if config.run is None:
        return config.first_turn_user_message
    if config.first_turn_user_message is not None:
        raise ValueError("a run session's first message comes from its topology")
    return run_first_message(config.run)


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
