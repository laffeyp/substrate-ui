# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that an interrupt sent while a turn is starting ends that turn."""

from __future__ import annotations

from pathlib import Path

import pytest

from substrate_testing import runtime_faults

from substrate import PRODUCER_CANCELLED, PRODUCER_STARTED, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.session_build import session_config
from support.registry_build import make_registry
from substrate import Topology


@pytest.fixture
def cancel_on_creation(monkeypatch: pytest.MonkeyPatch) -> set[str]:
    return runtime_faults.cancel_on_creation(monkeypatch)


def _registry(tmp_path: Path) -> Sessions:
    def factory(
        manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        return SessionTopology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                driver_context_tokens=100_000,
                seed="SEED",
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
            )
        )

    return make_registry(base=tmp_path / "sessions", session_topology_factory=factory)


def test_a_turn_interrupted_during_its_bootstrap_ends_interrupted(
    tmp_path: Path, cancel_on_creation: set[str]
) -> None:
    reg = _registry(tmp_path)
    session_id = "s_00000000000000c1"
    manifest = reg.catalog.create(
        session_id=session_id,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="SEED",
        make_repository=False,
    )

    def build(_m: SessionManifest, _root: Path, text: str = "first") -> UserMessage:
        return UserMessage(
            text=text,
            turn_index=reg.turn_queue.next_turn_index(session_id),
            assembled_prompt=text,
            slash_source="user",
        )

    reg.dispatcher.turn_sync(session_id, resume_event_builder=build)
    cancel_on_creation.add("model")
    final, _root = reg.dispatcher.turn_sync(
        session_id, resume_event_builder=lambda m, r: build(m, r, "second"), timeout_seconds=30
    )
    events = list(read_record(manifest.record_root))
    tail = [e["kind"] for e in events[-6:]]
    assert tail == [
        PRODUCER_STARTED,
        PRODUCER_CANCELLED,
        "substrate.TriggerFired",
        PRODUCER_STARTED,
        "Returned",
        "substrate.TerminationMatched",
    ]
    assert events[-2]["payload"]["reason"] == "interrupted"
    assert final.status == "parked"
    cancel_on_creation.clear()
    reg.dispatcher.turn_sync(
        session_id, resume_event_builder=lambda m, r: build(m, r, "third"), timeout_seconds=30
    )
    replies = [e for e in read_record(manifest.record_root) if e["kind"] == "ModelReply"]
    assert replies[-1]["payload"]["turn_index"] == 2
