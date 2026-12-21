# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Makes a parent session and its child, for a test of what a parent's end or deletion does."""

from __future__ import annotations

import uuid

from topologies.session.session_management.sessions import Sessions
from topologies.session.session_records.run_lineage.run_record import ParentLink


def create_pair(sessions: Sessions, workspace: str) -> tuple[str, str]:
    parent_id = _create(sessions, "builder", workspace, None)
    return parent_id, _create(sessions, "reviewer", workspace, ParentLink(parent_id))


def _create(sessions: Sessions, role: str, workspace: str, parent: ParentLink | None) -> str:
    session_id = f"s_pair_{role}_{uuid.uuid4().hex[:12]}"
    sessions.catalog.create(
        session_id=session_id,
        name=f"{role}-{uuid.uuid4().hex[:6]}",
        driver="deterministic",
        workspace=workspace,
        workspace_shape="flat",
        bundle=None,
        seed="",
        parent=parent,
    )
    return session_id
