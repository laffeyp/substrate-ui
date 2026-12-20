# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 208 — seed-alone-exceeds guard fires exactly one SessionWarning at open.

Since K263 the `session_prompt` producer writes the warning. On a session with no prompt
source, the producer and its `initial` are registered only when
`count_tokens(seed) + count_tokens(per_turn) > driver_context_tokens * 0.6`. The producer
emits one `SessionWarning{kind:"seed_alone_exceeds"}` and completes, so the vocabulary-lock
§F #6 cadence "at most once per (session_id, condition_kind)" holds by construction — no
trigger re-fires it.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from substrate import Initial, Producer, Runtime, Topology, read_record
from substrate.record.replay import assert_replayable
from substrate.termination.recipes import threshold_count
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate.testing_support.assertions import assert_event
from topologies.session.events import SessionWarning
from topologies.session.topology_definition import session_topology
from topologies.session.session_vocabulary.kinds import SessionProducerKind

from support.text import varied_text
from support.session_build import session_config

pytestmark = pytest.mark.filterwarnings(r"ignore:session_topology\(record_root=None\)")


def _open(
    *,
    seed: str,
    driver_context_tokens: int,
    per_turn: str = "",
    session_id: str = "sess-1",
) -> Topology:
    return session_topology(
        config=session_config(
            driver=DeterministicResponder("x"),
            driver_context_tokens=driver_context_tokens,
            seed=seed,
            per_turn=per_turn,
            tools={},
            session_id=session_id,
            workspace_path="/tmp/x",
        )
    )


def _initial_kinds(topology: Topology) -> set[str]:
    return {initial.producer.kind for initial in topology.initial}


def test_small_seed_still_arms_the_initial() -> None:
    session = _open(seed="you are a companion", driver_context_tokens=32768)
    assert SessionProducerKind.SESSION_PROMPT in _initial_kinds(session)


def test_seed_exceeding_headroom_arms_the_initial() -> None:
    session = _open(seed=varied_text(20000), driver_context_tokens=4096)
    assert SessionProducerKind.SESSION_PROMPT in _initial_kinds(session)


def test_seed_plus_per_turn_crossing_boundary_arms_the_initial() -> None:
    session = _open(
        seed=varied_text(12000), per_turn=varied_text(20000), driver_context_tokens=12288
    )
    assert SessionProducerKind.SESSION_PROMPT in _initial_kinds(session)


@pytest.mark.asyncio
async def test_session_prompt_emits_exactly_one_warning_and_completes(tmp_path: Path) -> None:
    session = _open(
        seed=varied_text(20000),
        driver_context_tokens=4096,
        session_id="sess-warn",
    )
    warning_body = session.bodies_for_run()[SessionProducerKind.SESSION_PROMPT]

    session_prompt: Producer[Any, Any] = Producer(
        warning_body, (SessionWarning,), deterministic=True
    )
    solo_topo = Topology(
        producers=(session_prompt,),
        initial=(Initial(session_prompt, input={}),),
        termination=threshold_count("SessionWarning", 1),
    )

    record_root = tmp_path / "sess-warn"
    await Runtime(record_root).run(solo_topo)
    payload_kinds = [
        e["kind"] for e in read_record(record_root) if not e["kind"].startswith("substrate.")
    ]
    assert payload_kinds == ["SessionWarning"]
    warning = assert_event(
        record_root,
        "SessionWarning",
        session_id="sess-warn",
        driver_context_tokens=4096,
    )
    assert warning["payload"]["kind"] == "seed_alone_exceeds"
    assert warning["payload"]["seed_tokens"] > warning["payload"]["driver_context_tokens"] * 0.6
    assert_replayable(record_root, "3a")
