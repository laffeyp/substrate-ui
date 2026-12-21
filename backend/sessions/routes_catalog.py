# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session catalog: the session list, one session, a session by name, and the workspaces."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlparse

from topologies.session.session_vocabulary.controls import Control
from backend.exchange import Exchange
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.status_buckets import STATUS_ORDER
from topologies.session.session_management.session_catalog.status_buckets import by_workspace
from topologies.session.session_management.session_catalog.status_buckets import sessions_by_status
from topologies.session.workspace_access.recent_workspaces import recent_workspaces
from topologies.session.workspace_access.recent_workspaces import remember_workspace

if TYPE_CHECKING:
    from backend.app_state import App


def listed_manifests(app: App) -> list[SessionManifest]:
    return [] if app.sessions is None else app.sessions.catalog.list_all()


def session_rows(app: App) -> list[dict[str, Any]]:
    snapshot = sessions_by_status(listed_manifests(app))
    return [row for bucket in STATUS_ORDER for row in snapshot[bucket]]


def session_list(h: Exchange) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    h.json(sessions_by_status(h.app.sessions.catalog.list_all()))


def session_get(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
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
            "next_turn_index": h.app.sessions.turn_queue.next_turn_index(session_id),
        }
    )


def session_by_name(h: Exchange, name: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    session_id = h.app.sessions.names.by_name(name)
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
    h.json(by_workspace(listed_manifests(h.app), target, offset, limit))
