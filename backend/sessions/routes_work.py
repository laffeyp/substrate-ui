# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's background work: its tasks, its runs and its delegate children, and their stops."""

from __future__ import annotations

from backend.exchange import Exchange


def session_tasks(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"tasks": h.app.background_work.task_rows(session_id)})


def session_task_stop(h: Exchange, session_id: str, task_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        row = h.app.background_work.stop_task(session_id, task_id)
    except KeyError:
        h.error(404, f"unknown task {task_id!r} in session {session_id!r}")
        return
    h.json(row)


def session_children(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json(
        {
            "children": h.app.background_work.child_rows(
                h.app.sessions.catalog.list_all(), session_id
            )
        }
    )


def session_runs(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"runs": h.app.background_work.run_rows(session_id)})


def session_run_stop(h: Exchange, session_id: str, run_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        rows = h.app.background_work.stop_run(session_id, run_id)
    except KeyError:
        h.error(404, f"unknown run {run_id!r} in session {session_id!r}")
        return
    h.json({"runs": rows})
