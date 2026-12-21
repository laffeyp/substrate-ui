# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Orchestration check 3.7: a message to an ended session starts the record's next run."""

from __future__ import annotations

from typing import NoReturn
from pathlib import Path
from typing import Any

import pytest

from substrate import RUN_FINALISED, RUN_STARTED, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import SessionEndRequested
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from support.registry_build import build_registry, run_turn
from support.registry_build import make_registry

SESSION_ID = "s_00000000000000b1"


def _ended_session(tmp_path: Path) -> Sessions:
    registry = build_registry(tmp_path, DeterministicResponder(seed=0))
    registry.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    run_turn(registry, SESSION_ID, "first", timeout=30.0)
    ended, _root = registry.dispatcher.turn_sync(
        SESSION_ID, resume_event=SessionEndRequested(session_id=SESSION_ID, source="test")
    )
    assert ended.status == SessionStatus.ENDED
    return registry


def _runs(record_root: str) -> list[list[dict[str, Any]]]:
    runs: list[list[dict[str, Any]]] = []
    for envelope in read_record(record_root):
        if envelope["kind"] == RUN_STARTED:
            runs.append([])
        runs[-1].append(envelope)
    return runs


def test_a_message_after_an_end_makes_a_second_run_naming_the_first(tmp_path: Path) -> None:
    registry = _ended_session(tmp_path)
    resumed, root = run_turn(registry, SESSION_ID, "second", timeout=30.0)
    assert resumed.status == SessionStatus.PARKED
    runs = _runs(str(root))
    assert len(runs) == 2
    for run in runs:
        kinds = [envelope["kind"] for envelope in run]
        assert kinds.count(RUN_STARTED) == 1
        assert kinds.count(RUN_FINALISED) <= 1
    assert [envelope["kind"] for envelope in runs[0]].count(RUN_FINALISED) == 1
    first_run_id = runs[0][0]["payload"]["run_id"]
    assert runs[1][0]["payload"]["previous_run_id"] == first_run_id
    sequence = [envelope["seq"] for run in runs for envelope in run]
    assert sequence == list(range(len(sequence)))


def test_a_turn_refused_before_it_starts_leaves_an_ended_session_ended(tmp_path: Path) -> None:
    registry = _ended_session(tmp_path)

    def refuse(_manifest: SessionManifest, _record_root: Path) -> NoReturn:
        raise ValueError("the message was refused")

    with pytest.raises(ValueError, match="refused"):
        registry.dispatcher.turn_sync(SESSION_ID, resume_event_builder=refuse)

    assert registry.catalog.get(SESSION_ID).status == SessionStatus.ENDED
    on_disk = make_registry(base=tmp_path / "sessions").catalog.get(SESSION_ID)
    assert on_disk is not None and on_disk.status == SessionStatus.ENDED
