# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A run record holds its record root and its parent link; a session's manifest gives its own."""

from __future__ import annotations

import dataclasses
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord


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
    record = RunRecord(Path("/records/r"), None)
    with pytest.raises(dataclasses.FrozenInstanceError):
        record.parent = link  # type: ignore[misc]


def test_a_session_a_person_opened_has_no_parent() -> None:
    record = manifest("s_root", None).run_record
    assert record == RunRecord(Path("/state/sessions/s_root/record"), None)


def test_a_session_with_a_parent_gives_its_link() -> None:
    record = manifest("s_child", ParentLink("s_root")).run_record
    assert record == RunRecord(Path("/state/sessions/s_child/record"), ParentLink("s_root"))
