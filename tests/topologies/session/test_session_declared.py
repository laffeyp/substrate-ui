# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the session is a Topology of typed parts, and that the names of its Producers,
Triggers and Views are those the records hold."""

from __future__ import annotations

import json
from pathlib import Path

from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate import Runtime, Topology, all_divergences, read_record
from topologies.session.topology import SessionTopology
from support.ci_session import calculator_ci_session
from substrate_tools.calculator import CALCULATOR
from support.session_build import session_config

_GOLDEN = Path(__file__).parents[2] / "fixtures"

_PRODUCER_KINDS = [
    "session_started",
    "model",
    "tool",
    "return",
    "session_end",
    "session_prompt",
    "interrupt_fragment",
    "skill_fragment",
    "session_input",
]
_TRIGGER_IDS = [
    "session_started",
    "session-prompt-on-user-message-change",
    "skill-fragment-on-user-message",
    "skill-fragment-on-session-prompt-change",
    "model-on-session-prompt-change",
    "model-on-skill-fragment",
    "tool-on-tool-call",
    "model-on-tool-result",
    "model-wrap-up-on-tool-result",
    "return-on-reply",
    "return-on-model-error",
    "return-on-interrupt",
    "model-on-user-message",
    "interrupt-fragment-on-interrupt-request",
    "end-on-exit",
    "end-on-turn-cap",
    "end-on-end-request",
]
_VIEWS = [
    "results",
    "user_turns",
    "user_messages",
    "returned_turns",
    "fragment_cohort",
    "session_settings",
    "turn_history",
    "turn_state",
]


def _name_map() -> dict[str, str]:
    return json.loads((_GOLDEN / "name_map_session.json").read_text())


def _ci_base() -> Topology:
    return SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            seed="you are a companion in a terminal session",
            tools=CALCULATOR,
            turn_max_steps=8,
            session_id="s_CI",
            workspace_path="/tmp/session-ci",  # noqa: S108 — a label on the record
        )
    )


def test_session_is_a_topology_built_from_typed_parts() -> None:
    topo = _ci_base()
    assert isinstance(topo, Topology)
    assert [p.kind for p in topo.producers] == _PRODUCER_KINDS
    assert [t.id for t in topo.triggers] == _TRIGGER_IDS
    assert [v.wire_name for v in topo.views] == _VIEWS
    assert len(topo.initial) == 1 and topo.initial[0].producer.kind == "session_prompt"


def test_only_the_tool_producer_is_stateful() -> None:
    producers = {p.kind: p for p in _ci_base().producers}
    assert producers["tool"].state is not None
    for kind, p in producers.items():
        if kind != "tool":
            assert p.state is None, f"{kind} should be stateless"


async def test_declaration_equals_committed_record_under_name_map(tmp_path: Path) -> None:
    committed = _GOLDEN / "records" / "session" / "ci_mode.record"
    new_root = tmp_path / "session"
    result = await Runtime(new_root).run(calculator_ci_session())
    assert result.status == "finalised"

    started = {
        e["payload"]["producer"]["kind"]
        for e in read_record(str(new_root))
        if e["kind"] == "substrate.ProducerStarted"
    }
    assert {"session_started", "session_prompt", "model", "return", "session_end"} <= started

    diffs = all_divergences(str(committed), str(new_root), _name_map())
    assert diffs == [], f"session: {diffs}"


async def test_run_is_reproducible(tmp_path: Path) -> None:
    roots = []
    for i in range(2):
        root = tmp_path / f"run{i}"
        await Runtime(root).run(calculator_ci_session())
        roots.append(root)
    assert all_divergences(str(roots[0]), str(roots[1]), {}) == []
