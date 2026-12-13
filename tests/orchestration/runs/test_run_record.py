# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A run record holds its record root, its starter, whether a person may write to it and its parent
link; a session's manifest and a held run each give theirs."""

from __future__ import annotations

import dataclasses
import threading
from pathlib import Path

import pytest

from substrate.agents.deterministic_responder import DeterministicResponder
from orchestration.registry.manifest import SessionManifest, SessionStatus
from orchestration.runs.run_record import ParentLink, RunRecord, Starter
from orchestration.session_runs.run_table import HeldRun, RunTable
from orchestration.session.topology import session_topology
from support.session_build import session_config


def manifest(session_id: str, parent: ParentLink | None) -> SessionManifest:
    return SessionManifest(
        session_id=session_id,
        name=None,
        created_at=1.0,
        driver="deterministic",
        workspace="/workspaces/demo",
        workspace_shape="flat",
        record_root=f"/state/sessions/{session_id}/record",
        status=SessionStatus.PARKED,
        bundle=None,
        seed="",
        parent=parent,
    )


def test_a_parent_link_names_the_session_that_started_the_run() -> None:
    link = ParentLink("s_parent")
    assert link.session_id == "s_parent"
    assert link == ParentLink("s_parent") and link != ParentLink("s_other")
    assert len({link, ParentLink("s_parent")}) == 1


def test_a_parent_link_and_a_run_record_are_frozen() -> None:
    link = ParentLink("s_parent")
    with pytest.raises(dataclasses.FrozenInstanceError):
        link.session_id = "s_other"  # type: ignore[misc]
    record = RunRecord(Path("/records/r"), Starter.PERSON, True, None)
    with pytest.raises(dataclasses.FrozenInstanceError):
        record.writable = False  # type: ignore[misc]


def test_a_session_a_person_opened_is_started_by_a_person_and_writable() -> None:
    record = manifest("s_root", None).run_record
    assert record == RunRecord(Path("/state/sessions/s_root/record"), Starter.PERSON, True, None)


def test_a_session_with_a_parent_is_started_by_its_parent_and_writable() -> None:
    record = manifest("s_child", ParentLink("s_root")).run_record
    assert record == RunRecord(
        Path("/state/sessions/s_child/record"), Starter.PARENT, True, ParentLink("s_root")
    )


def test_a_held_run_is_started_by_its_parent_and_not_writable(tmp_path: Path) -> None:
    table = RunTable()
    root = tmp_path / "run"
    held = table.start(
        ParentLink("s_caller"),
        "r_1",
        "build",
        [],
        session_topology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                tools={},
                session_id="s_r_1",
                workspace_path=str(tmp_path),
            )
        ),
        root,
    )
    held.done.wait(30)
    assert isinstance(held, HeldRun) and isinstance(held.done, threading.Event)
    assert held.run_record == RunRecord(root, Starter.PARENT, False, ParentLink("s_caller"))
