# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session list by status, and the sessions of one workspace."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.workspace_access.recent_workspaces import canonical_workspace
from topologies.session.workspace_access.recent_workspaces import is_per_session_sandbox

STATUS_ORDER = ("live", "parked", "interrupted", "ended")

_BUCKET_OF = {
    SessionStatus.RUNNING: "live",
    SessionStatus.PARKED: "parked",
    SessionStatus.ENDED: "ended",
    SessionStatus.INTERRUPTED: "interrupted",
}


def _row(manifest: SessionManifest) -> dict[str, Any]:
    return {
        "session_id": manifest.session_id,
        "name": manifest.name,
        "driver": manifest.driver,
        "workspace": manifest.workspace,
        "workspace_shape": manifest.workspace_shape,
        "record": manifest.record_root,
        "created_at": manifest.created_at,
        "bundle": manifest.bundle,
    }


def sessions_by_status(manifests: Iterable[SessionManifest]) -> dict[str, list[dict[str, Any]]]:
    buckets: dict[str, list[dict[str, Any]]] = {bucket: [] for bucket in _BUCKET_OF.values()}
    for manifest in manifests:
        buckets[_BUCKET_OF[manifest.status]].append(_row(manifest))
    return buckets


def _is_in(workspace: str, folder: str) -> bool:
    if workspace == folder:
        return True
    sessions_folder = canonical_workspace(str(state_folders.sessions_base()))
    return folder == sessions_folder and is_per_session_sandbox(workspace)


def by_workspace(
    manifests: Iterable[SessionManifest], target: str, offset: int, limit: int
) -> dict[str, Any]:
    folder = canonical_workspace(target)
    buckets = sessions_by_status(manifests)
    rows = [
        {**row, "workspace": workspace, "status": bucket}
        for bucket in STATUS_ORDER
        for row in buckets[bucket]
        if _is_in(workspace := canonical_workspace(row["workspace"]), folder)
    ]
    rows.sort(key=lambda row: row["created_at"], reverse=True)
    return {
        "rows": rows[offset : offset + limit],
        "total": len(rows),
        "offset": offset,
        "limit": limit,
    }
