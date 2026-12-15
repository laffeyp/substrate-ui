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


def sessions_by_status(manifests: Iterable[SessionManifest]) -> dict[str, list[dict[str, Any]]]:
    buckets: dict[str, list[dict[str, Any]]] = {
        "live": [],
        "parked": [],
        "ended": [],
        "interrupted": [],
    }
    for manifest in manifests:
        payload = {
            "session_id": manifest.session_id,
            "name": manifest.name,
            "driver": manifest.driver,
            "workspace": manifest.workspace,
            "workspace_shape": manifest.workspace_shape,
            "record": manifest.record_root,
            "created_at": manifest.created_at,
            "bundle": manifest.bundle,
        }
        key = "live" if manifest.status == SessionStatus.RUNNING else manifest.status
        if key in buckets:
            buckets[key].append(payload)
    return buckets


def by_workspace(
    manifests: Iterable[SessionManifest], target: str, offset: int, limit: int
) -> dict[str, Any]:
    target_c = canonical_workspace(target)
    sessions_root_c = canonical_workspace(str(state_folders.sessions_base()))
    snapshot = sessions_by_status(manifests)
    merged: list[dict[str, Any]] = []
    for bucket_name in STATUS_ORDER:
        for row in snapshot.get(bucket_name, []):
            if not isinstance(row, dict):
                continue
            workspace = row.get("workspace")
            if not isinstance(workspace, str):
                continue
            canonical = canonical_workspace(workspace)
            matches = canonical == target_c or (
                target_c == sessions_root_c and is_per_session_sandbox(canonical)
            )
            if matches:
                merged.append({**row, "workspace": canonical, "status": bucket_name})
    merged.sort(key=lambda r: r.get("created_at") or 0, reverse=True)
    total = len(merged)
    page = merged[offset : offset + limit]
    return {"rows": page, "total": total, "offset": offset, "limit": limit}
