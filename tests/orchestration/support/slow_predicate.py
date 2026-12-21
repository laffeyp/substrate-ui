# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session whose tool-result Triggers have a predicate that takes a millisecond: the way a busy
machine slows one."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import pytest

from substrate import Predicate, Topology
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_tools.calculator import CALCULATOR
from topologies.session.triggers import factories as triggers
from topologies.session.topology_definition import session_topology
from topologies.session.events import UserMessage

from support.session_build import session_config

SLOW_SECONDS = 0.001
TOOL_STEPS = 5


def slow_the_tool_result_predicates(monkeypatch: pytest.MonkeyPatch) -> None:
    answers_reply = triggers.answers_reply

    def slowed(context: Any) -> bool:
        time.sleep(SLOW_SECONDS)
        return answers_reply(context)

    monkeypatch.setattr(triggers, "answers_reply", Predicate(slowed))


def first_message() -> UserMessage:
    return UserMessage(
        text="add five times", turn_index=0, assembled_prompt="", slash_source="chat"
    )


def five_tool_steps(session_id: str, first: UserMessage, workspace: Path) -> Topology:
    return session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            tools=CALCULATOR,
            turn_max_steps=8,
            session_id=session_id,
            workspace_path=str(workspace),
            script=[("add", [1, 1])] * TOOL_STEPS,
            first_turn_user_message=first,
        )
    )


def recorded_kinds(envelopes: list[dict[str, Any]]) -> list[str]:
    return [e["kind"] for e in envelopes]
