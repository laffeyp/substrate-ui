# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session catalog: the session list, one session, a session by name, and the workspaces."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlparse

from substrate_boundary import Control
from daemon.exchange import Exchange
from daemon.sessions.catalog import list_sessions_snapshot
from orchestration import state_folders
from orchestration.workspace.recent_workspaces import (
    canonical_workspace,
    is_per_session_sandbox,
    recent_workspaces,
    remember_workspace,
)

if TYPE_CHECKING:
    from daemon.app_state import App


def session_rows(app: App) -> list[dict[str, Any]]:
    snapshot = list_sessions_snapshot(app)
    return [
        row for bucket in ("live", "parked", "interrupted", "ended") for row in snapshot[bucket]
    ]


def session_list(h: Exchange) -> None:
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    h.json(list_sessions_snapshot(h.app))


def session_get(h: Exchange, session_id: str) -> None:
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"not found: /api/session/{session_id}")
        return
    h.json(
        {
            "session_id": manifest.session_id,
            "name": manifest.name,
            "driver": manifest.driver,
            "workspace": manifest.workspace,
            "workspace_shape": manifest.workspace_shape,
            "bundle": manifest.bundle,
            Control.LENGTH: manifest.length,
            Control.TONE: manifest.tone,
            Control.HANDOFF: manifest.handoff,
            "language": manifest.language,
            "record": manifest.record_root,
            "created_at": manifest.created_at,
            "status": manifest.status,
            "role": manifest.role,
            "driver_params": dict(manifest.driver_params)
            if manifest.driver_params is not None
            else None,
            "tools": list(manifest.tools) if manifest.tools is not None else None,
            "next_turn_index": h.app.registry.next_turn_index(session_id),
        }
    )


def session_by_name(h: Exchange, name: str) -> None:
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    session_id = h.app.registry.by_name(name)
    if session_id is None:
        h.error(404, f"unknown session name: {name!r}")
        return
    h.json({"session_id": session_id, "name": name})


def workspace_add(h: Exchange) -> None:
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    ws_path = body.get("path")
    if not isinstance(ws_path, str) or not ws_path:
        h.error(400, "workspace add: {path: string} required")
        return
    remember_workspace(ws_path)
    h.json({"ok": True, "workspaces": recent_workspaces(session_rows(h.app))})


def workspaces_list(h: Exchange) -> None:
    h.json(recent_workspaces(session_rows(h.app)))


def sessions_by_workspace(h: Exchange) -> None:
    q = parse_qs(urlparse(h.path).query)
    target = (q.get("path", [""])[0] or "").strip()
    if not target:
        h.error(400, "path=<workspace> required")
        return
    try:
        offset = max(0, int(q.get("offset", ["0"])[0]))
        limit = max(1, min(500, int(q.get("limit", ["50"])[0])))
    except ValueError:
        h.error(400, "offset and limit must be integers")
        return
    target_c = canonical_workspace(target)
    sessions_root_c = canonical_workspace(str(state_folders.sessions_base()))
    snap = list_sessions_snapshot(h.app)
    merged: list[dict[str, Any]] = []
    for bucket_name in ("live", "parked", "interrupted", "ended"):
        for row in snap.get(bucket_name, []):
            if not isinstance(row, dict):
                continue
            ws = row.get("workspace")
            if not isinstance(ws, str):
                continue
            ws_c = canonical_workspace(ws)
            matches = ws_c == target_c or (
                target_c == sessions_root_c and is_per_session_sandbox(ws_c)
            )
            if matches:
                merged.append({**row, "workspace": ws_c, "status": bucket_name})
    merged.sort(key=lambda r: r.get("created_at") or 0, reverse=True)
    total = len(merged)
    page = merged[offset : offset + limit]
    h.json({"rows": page, "total": total, "offset": offset, "limit": limit})
