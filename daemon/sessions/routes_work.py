# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's background work: its tasks, its runs and its delegate children, and their stops."""

from __future__ import annotations

from daemon.exchange import Exchange


def _session_tasks(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/tasks: the session's bash background tasks."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"tasks": [t.describe() for t in h.app.tasks.tasks_of(session_id)]})


def _session_task_stop(h: Exchange, session_id: str, task_id: str) -> None:
    """POST /api/session/<id>/tasks/<task_id>/stop: stop the task. The model hears of it at its
    next step."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        task = h.app.tasks.get(session_id, task_id)
    except KeyError:
        h.error(404, f"unknown task {task_id!r} in session {session_id!r}")
        return
    h.app.tasks.stop(task, "stopped from the app")
    h.json(task.describe())


def _session_children(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/children: the sessions whose parent it is (a delegate's
    children), oldest first."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    children = sorted(h.app.registry.list_children(session_id), key=lambda m: m.created_at)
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


def _session_runs(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/runs: the runs the session started."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    h.json({"runs": h.app.runs.listing(session_id)})


def _session_run_stop(h: Exchange, session_id: str, run_id: str) -> None:
    """POST /api/session/<id>/runs/<run_id>/stop: stop the run. Its session ends `caller_stop`
    and the caller's model is told at its next step."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session {session_id!r}")
        return
    try:
        h.app.runs.stop(session_id, run_id)
    except KeyError:
        h.error(404, f"unknown run {run_id!r} in session {session_id!r}")
        return
    h.json({"runs": h.app.runs.listing(session_id)})
