# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Assemble the producers registered by the session topology."""

from __future__ import annotations

from typing import Any, NamedTuple

from substrate import Producer
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.token_count import count_tokens
from topologies.session.configuration import SessionConfig
from topologies.session.session_records.current_record import own_record
from topologies.session.events import BackgroundTaskEnded
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import LanguageDrift
from topologies.session.events import LanguageProfile
from topologies.session.events import ModelReply
from topologies.session.events import ModelReplyFragment
from topologies.session.events import ModelThinking
from topologies.session.events import PromptComposed
from topologies.session.events import PromptFragment
from topologies.session.events import Returned
from topologies.session.events import SessionChanged
from topologies.session.events import SessionEnded
from topologies.session.events import SessionStarted
from topologies.session.events import SessionWarning
from topologies.session.events import ToolCall
from topologies.session.events import ToolProgress
from topologies.session.events import ToolResult
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TranscriptCompacted
from topologies.session.events import UserMessage
from topologies.session.language_analysis.producer import language_producer_factory
from topologies.session.producers.lifecycle import first_message_factory
from topologies.session.producers.lifecycle import return_factory
from topologies.session.producers.lifecycle import session_end_factory
from topologies.session.producers.lifecycle import session_started_factory
from topologies.session.producers.lifecycle import session_tool_factory
from topologies.session.producers.model_step import model_factory
from topologies.session.prompt_assembly.history_window import transcript_limit
from topologies.session.prompt_assembly.interrupt_fragment import (
    interrupt_fragment_producer_factory,
)
from topologies.session.prompt_assembly.session_prompt_producer import (
    session_prompt_producer_factory,
)
from topologies.session.prompt_assembly.session_prompt_producer import session_prompt_sources
from topologies.session.prompt_assembly.model_skills.skills import skill_fragment_producer_factory
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.triggers.inputs import SessionFacts
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionWarningKind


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
            SESSION_INPUT,
        ]


def seed_warning_of(config: SessionConfig, facts: SessionFacts) -> SessionWarning | None:
    seed_tokens = count_tokens(config.seed) + count_tokens(facts.resolved_per_turn)
    if transcript_limit(seed_tokens, config.context_window, config.max_output_tokens) >= 0:
        return None
    return SessionWarning(
        session_id=config.session_id,
        kind=SessionWarningKind.SEED_ALONE_EXCEEDS,
        seed_tokens=seed_tokens,
        context_window=config.context_window,
    )


def core_producers(config: SessionConfig, facts: SessionFacts) -> tuple[Producer[Any, Any], ...]:
    tool_state = session_tool_factory(config)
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
        (ToolProgress, ToolResult),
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
        tools_withheld=config.tools_withheld,
    )
    return Producer(
        session_prompt_producer_factory(
            session_id=config.session_id,
            sources=sources,
            seed_warning=seed_warning_of(config, facts),
            continued_session=config.continued_session,
            tools_withheld=config.tools_withheld,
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
