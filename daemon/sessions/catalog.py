# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session list the daemon answers with."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from substrate_boundary import SessionStatus

if TYPE_CHECKING:
    from daemon.app_state import App


def list_sessions_snapshot(app: App) -> dict[str, list[dict[str, Any]]]:
    """Every session manifest bucketed by status. GET /api/session renders it as is;
    `recent_workspaces` derives distinct workspace paths from it when there is no
    ~/.substrate/recent-workspaces.json. The buckets are empty until the registry has booted."""
    buckets: dict[str, list[dict[str, Any]]] = {
        "live": [],
        "parked": [],
        "ended": [],
        "interrupted": [],
    }
    if app.registry is None:
        return buckets
    for manifest in app.registry.list_all():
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
