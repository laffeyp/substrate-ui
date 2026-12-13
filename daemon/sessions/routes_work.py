# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's background work: its tasks, its runs and its delegate children, and their stops."""

from __future__ import annotations

from daemon.exchange import Exchange
from orchestration.runs import parent_links
from orchestration.runs.run_record import ParentLink


def session_tasks(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"tasks": [t.describe() for t in h.app.tasks.tasks_of(session_id)]})


def session_task_stop(h: Exchange, session_id: str, task_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        task = h.app.tasks.get(session_id, task_id)
    except KeyError:
        h.error(404, f"unknown task {task_id!r} in session {session_id!r}")
        return
    h.app.tasks.stop(task, "stopped from the app")
    h.json(task.describe())


def session_children(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    children = sorted(
        parent_links.list_children(h.app.sessions.catalog.list_all(), session_id),
        key=lambda m: m.created_at,
    )
    h.json(
        {
            "children": [
                {
                    "session_id": m.session_id,
                    "name": m.name,
                    "driver": m.driver,
                    "created_at": m.created_at,
                }
                for m in children
            ]
        }
    )


def session_runs(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"runs": h.app.runs.listing(ParentLink(session_id))})


def session_run_stop(h: Exchange, session_id: str, run_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        h.app.runs.stop(ParentLink(session_id), run_id)
    except KeyError:
        h.error(404, f"unknown run {run_id!r} in session {session_id!r}")
        return
    h.json({"runs": h.app.runs.listing(ParentLink(session_id))})
