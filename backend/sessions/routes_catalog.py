# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session catalog: the session list, one session, a session by name, and the workspaces."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlparse

from backend.exchange import Exchange
from topologies.session.session_management.session_catalog.status_buckets import (
    STATUS_ORDER,
    by_workspace,
    sessions_by_status,
)
from topologies.session.session_vocabulary.controls import Control
from topologies.session.workspace_access.recent_workspaces import (
    recent_workspaces,
    remember_workspace,
)

if TYPE_CHECKING:
    from backend.app_state import App

_PAGE_MAX = 500


def _session_rows(app: App) -> list[dict[str, Any]]:
    listed = sessions_by_status(app.sessions.catalog.list_all())
    return [row for status in STATUS_ORDER for row in listed[status]]


def session_list(exchange: Exchange) -> None:
    exchange.json(sessions_by_status(exchange.app.sessions.catalog.list_all()))


def session_get(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    manifest = sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"not found: /api/session/{session_id}")
        return
    exchange.json(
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
            "driver_params": manifest.driver_params,
            "tools": manifest.tools,
            "next_turn_index": sessions.turn_queue.next_turn_index(session_id),
        }
    )


def session_by_name(exchange: Exchange, name: str) -> None:
    session_id = exchange.app.sessions.names.by_name(name)
    if session_id is None:
        exchange.error(404, f"unknown session name: {name!r}")
        return
    exchange.json({"session_id": session_id, "name": name})


def workspace_add(exchange: Exchange) -> None:
    try:
        body = exchange.read_json_body()
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    path = body.get("path")
    if not isinstance(path, str) or not path:
        exchange.error(400, "workspace add: {path: string} required")
        return
    remember_workspace(path)
    exchange.json({"ok": True, "workspaces": recent_workspaces(_session_rows(exchange.app))})


def workspaces_list(exchange: Exchange) -> None:
    exchange.json(recent_workspaces(_session_rows(exchange.app)))


def _page(query: dict[str, list[str]]) -> tuple[int, int]:
    try:
        offset, limit = int(query.get("offset", ["0"])[0]), int(query.get("limit", ["50"])[0])
    except ValueError as exc:
        raise ValueError("offset and limit must be integers") from exc
    return max(0, offset), max(1, min(_PAGE_MAX, limit))


def sessions_by_workspace(exchange: Exchange) -> None:
    query = parse_qs(urlparse(exchange.path).query)
    workspace = query.get("path", [""])[0].strip()
    if not workspace:
        exchange.error(400, "path=<workspace> required")
        return
    try:
        offset, limit = _page(query)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    manifests = exchange.app.sessions.catalog.list_all()
    exchange.json(by_workspace(manifests, workspace, offset, limit))
