# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Producer kinds, Triggers, Views, initial Producer and external kinds of a built session
are the lists the split of `session_topology` must keep, in order (check 3.8)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import Topology
from substrate.event import recorded_kind
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_tools.calculator import CALCULATOR
from topologies.session.topology_configuration import SessionConfig
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.topology_definition import session_topology
from topologies.session.events import UserMessage
from support.ci_session import calculator_ci_session
from support.session_build import session_config

EXPECTED: dict[str, dict[str, Any]] = {
    "plain": {
        "producers": [
            "session_started",
            "model",
            "tool",
            "return",
            "session_end",
            "session_prompt",
            "interrupt_fragment",
            "skill_fragment",
            "session_input",
        ],
        "triggers": [
            ("session_started", "session_started", ["substrate.RunStarted"]),
            ("session-prompt-on-user-message-change", "session_prompt", ["UserMessage"]),
            ("skill-fragment-on-user-message", "skill_fragment", ["UserMessage"]),
            (
                "skill-fragment-on-session-prompt-change",
                "skill_fragment",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-session-prompt-change",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-skill-fragment",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("tool-on-tool-call", "tool", ["ToolCall"]),
            ("model-on-tool-result", "model", ["ToolResult"]),
            ("model-wrap-up-on-tool-result", "model", ["ToolResult"]),
            ("return-on-reply", "return", ["ModelReply"]),
            ("return-on-model-error", "return", ["substrate.ProducerFailed"]),
            ("return-on-interrupt", "return", ["substrate.ProducerCancelled"]),
            ("model-on-user-message", "model", ["UserMessage"]),
            (
                "interrupt-fragment-on-interrupt-request",
                "interrupt_fragment",
                ["InterruptRequested"],
            ),
            ("end-on-exit", "session_end", ["UserMessage"]),
            ("end-on-turn-cap", "session_end", ["UserMessage"]),
            ("end-on-end-request", "session_end", ["SessionEndRequested"]),
        ],
        "views": [
            "results",
            "user_turns",
            "user_messages",
            "returned_turns",
            "fragment_cohort",
            "session_settings",
            "turn_history",
            "turn_state",
        ],
        "initials": [("session_prompt", {})],
        "external": [
            "InterruptRequested",
            "SessionEndRequested",
            "ToolProgress",
            "substrate.ProducerCancelled",
            "substrate.ProducerCompleted",
            "substrate.ProducerFailed",
            "substrate.RunStarted",
        ],
    },
    "full": {
        "producers": [
            "session_started",
            "model",
            "tool",
            "return",
            "session_end",
            "session_prompt",
            "first_message",
            "interrupt_fragment",
            "skill_fragment",
            "language",
            "session_input",
        ],
        "triggers": [
            ("session_started", "session_started", ["substrate.RunStarted"]),
            ("session-prompt-on-user-message-change", "session_prompt", ["UserMessage"]),
            (
                "first-message-on-session-prompt",
                "first_message",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("skill-fragment-on-user-message", "skill_fragment", ["UserMessage"]),
            (
                "skill-fragment-on-session-prompt-change",
                "skill_fragment",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-session-prompt-change",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-skill-fragment",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("tool-on-tool-call", "tool", ["ToolCall"]),
            ("model-on-tool-result", "model", ["ToolResult"]),
            ("model-wrap-up-on-tool-result", "model", ["ToolResult"]),
            ("language-on-reply", "language", ["ModelReply"]),
            (
                "return-on-language",
                "return",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("return-on-reply", "return", ["ModelReply"]),
            ("return-on-model-error", "return", ["substrate.ProducerFailed"]),
            ("return-on-interrupt", "return", ["substrate.ProducerCancelled"]),
            ("model-on-user-message", "model", ["UserMessage"]),
            (
                "interrupt-fragment-on-interrupt-request",
                "interrupt_fragment",
                ["InterruptRequested"],
            ),
            ("end-on-exit", "session_end", ["UserMessage"]),
            ("end-on-turn-cap", "session_end", ["UserMessage"]),
            ("end-on-end-request", "session_end", ["SessionEndRequested"]),
        ],
        "views": [
            "results",
            "user_turns",
            "user_messages",
            "returned_turns",
            "fragment_cohort",
            "session_settings",
            "turn_history",
            "turn_state",
        ],
        "initials": [("session_prompt", {})],
        "external": [
            "InterruptRequested",
            "SessionEndRequested",
            "ToolProgress",
            "substrate.ProducerCancelled",
            "substrate.ProducerCompleted",
            "substrate.ProducerFailed",
            "substrate.RunStarted",
        ],
    },
    "run": {
        "producers": [
            "session_started",
            "model",
            "tool",
            "return",
            "session_end",
            "session_prompt",
            "first_message",
            "interrupt_fragment",
            "skill_fragment",
            "session_input",
            "report",
        ],
        "triggers": [
            ("session_started", "session_started", ["substrate.RunStarted"]),
            ("session-prompt-on-user-message-change", "session_prompt", ["UserMessage"]),
            (
                "first-message-on-session-prompt",
                "first_message",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("skill-fragment-on-user-message", "skill_fragment", ["UserMessage"]),
            (
                "skill-fragment-on-session-prompt-change",
                "skill_fragment",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-session-prompt-change",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-skill-fragment",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("tool-on-tool-call", "tool", ["ToolCall"]),
            ("model-on-tool-result", "model", ["ToolResult"]),
            ("model-wrap-up-on-tool-result", "model", ["ToolResult"]),
            ("return-on-reply", "return", ["ModelReply"]),
            ("return-on-model-error", "return", ["substrate.ProducerFailed"]),
            ("return-on-interrupt", "return", ["substrate.ProducerCancelled"]),
            ("model-on-user-message", "model", ["UserMessage"]),
            (
                "interrupt-fragment-on-interrupt-request",
                "interrupt_fragment",
                ["InterruptRequested"],
            ),
            ("end-on-exit", "session_end", ["UserMessage"]),
            ("end-on-turn-cap", "session_end", ["UserMessage"]),
            ("end-on-end-request", "session_end", ["SessionEndRequested"]),
            ("report-on-returned", "report", ["Returned"]),
        ],
        "views": [
            "results",
            "user_turns",
            "user_messages",
            "returned_turns",
            "fragment_cohort",
            "session_settings",
            "turn_history",
            "turn_state",
        ],
        "initials": [("session_prompt", {})],
        "external": [
            "InterruptRequested",
            "SessionEndRequested",
            "ToolProgress",
            "substrate.ProducerCancelled",
            "substrate.ProducerCompleted",
            "substrate.ProducerFailed",
            "substrate.RunStarted",
        ],
    },
    "ci": {
        "producers": [
            "session_started",
            "model",
            "tool",
            "return",
            "session_end",
            "session_prompt",
            "interrupt_fragment",
            "skill_fragment",
            "session_input",
            "driver_stepper",
        ],
        "triggers": [
            ("session_started", "session_started", ["substrate.RunStarted"]),
            ("session-prompt-on-user-message-change", "session_prompt", ["UserMessage"]),
            ("skill-fragment-on-user-message", "skill_fragment", ["UserMessage"]),
            (
                "skill-fragment-on-session-prompt-change",
                "skill_fragment",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-session-prompt-change",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            (
                "model-on-skill-fragment",
                "model",
                ["substrate.ProducerCompleted", "substrate.ProducerFailed"],
            ),
            ("tool-on-tool-call", "tool", ["ToolCall"]),
            ("model-on-tool-result", "model", ["ToolResult"]),
            ("model-wrap-up-on-tool-result", "model", ["ToolResult"]),
            ("return-on-reply", "return", ["ModelReply"]),
            ("return-on-model-error", "return", ["substrate.ProducerFailed"]),
            ("return-on-interrupt", "return", ["substrate.ProducerCancelled"]),
            ("model-on-user-message", "model", ["UserMessage"]),
            (
                "interrupt-fragment-on-interrupt-request",
                "interrupt_fragment",
                ["InterruptRequested"],
            ),
            ("end-on-exit", "session_end", ["UserMessage"]),
            ("end-on-turn-cap", "session_end", ["UserMessage"]),
            ("end-on-end-request", "session_end", ["SessionEndRequested"]),
            ("driver-stepper-on-returned", "driver_stepper", ["Park", "Returned"]),
        ],
        "views": [
            "results",
            "user_turns",
            "user_messages",
            "returned_turns",
            "fragment_cohort",
            "session_settings",
            "turn_history",
            "turn_state",
        ],
        "initials": [("session_prompt", {}), ("driver_stepper", {"turn_index": 0})],
        "external": [
            "InterruptRequested",
            "Park",
            "SessionEndRequested",
            "ToolProgress",
            "substrate.ProducerCancelled",
            "substrate.ProducerCompleted",
            "substrate.ProducerFailed",
            "substrate.RunStarted",
        ],
    },
}


def _shape(topology: Topology) -> dict[str, Any]:
    return {
        "producers": [producer.kind for producer in topology.producers],
        "triggers": [
            (trigger.id, trigger.start.kind, sorted(trigger.kinds)) for trigger in topology.triggers
        ],
        "views": [view.wire_name for view in topology.views],
        "initials": [(initial.producer.kind, initial.input) for initial in topology.initial],
        "external": sorted(recorded_kind(event_type) for event_type in topology.external),
    }


def _config(**settings: Any) -> SessionConfig:
    return session_config(
        driver=DeterministicResponder(seed=0),
        tools=dict(CALCULATOR),
        session_id="s",
        workspace_path="/tmp/x",
        **settings,
    )


def test_a_plain_session_registers_in_todays_order() -> None:
    assert _shape(session_topology(config=_config())) == EXPECTED["plain"]


def test_a_session_with_a_first_message_a_role_and_language_registers_in_todays_order() -> None:
    first = UserMessage(text="hi", turn_index=0, assembled_prompt="", slash_source="chat")
    config = _config(language=True, role="reviewer", first_turn_user_message=first)
    assert _shape(session_topology(config=config)) == EXPECTED["full"]


def test_a_run_session_registers_in_todays_order() -> None:
    run = RunSpec(worktree=Path("/tmp/x"), base="", first_message="hi")
    assert _shape(session_topology(config=_config(run=run))) == EXPECTED["run"]


def test_the_ci_session_registers_in_todays_order() -> None:
    assert _shape(calculator_ci_session()) == EXPECTED["ci"]
