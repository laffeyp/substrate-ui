# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The routes of a session: its opening, its turns, its edits, its events, its work and its end."""

from backend.sessions.language import session_language
from backend.sessions.lifecycle import load_daemon_config
from backend.sessions.routes_agent import agent_turn
from backend.sessions.routes_catalog import (
    session_by_name,
    session_get,
    session_list,
    sessions_by_workspace,
    workspace_add,
    workspaces_list,
)
from backend.sessions.routes_edit import session_delete, session_patch_and_report
from backend.sessions.routes_end import session_end, session_interrupt
from backend.sessions.routes_events import record_events_by_path, session_events
from backend.sessions.routes_open import session_create
from backend.sessions.routes_turn import session_mcp, session_turn
from backend.sessions.routes_work import (
    session_children,
    session_run_stop,
    session_runs,
    session_task_stop,
    session_tasks,
)

__all__ = [
    "agent_turn",
    "load_daemon_config",
    "record_events_by_path",
    "session_by_name",
    "session_children",
    "session_create",
    "session_delete",
    "session_end",
    "session_events",
    "session_get",
    "session_interrupt",
    "session_language",
    "session_list",
    "session_mcp",
    "session_patch_and_report",
    "session_run_stop",
    "session_runs",
    "session_task_stop",
    "session_tasks",
    "session_turn",
    "sessions_by_workspace",
    "workspace_add",
    "workspaces_list",
]
