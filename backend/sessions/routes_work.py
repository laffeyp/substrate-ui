# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's background work: its tasks, its runs and its delegate children, and their stops."""

from __future__ import annotations

from backend.exchange import Exchange


def _is_known(exchange: Exchange, session_id: str) -> bool:
    return exchange.app.sessions.catalog.get(session_id) is not None


def session_tasks(exchange: Exchange, session_id: str) -> None:
    if not _is_known(exchange, session_id):
        exchange.error(404, f"unknown session {session_id!r}")
        return
    exchange.json({"tasks": exchange.app.background_work.task_rows(session_id)})


def session_task_stop(exchange: Exchange, session_id: str, task_id: str) -> None:
    if not _is_known(exchange, session_id):
        exchange.error(404, f"unknown session {session_id!r}")
        return
    try:
        row = exchange.app.background_work.stop_task(session_id, task_id)
    except KeyError:
        exchange.error(404, f"unknown task {task_id!r} in session {session_id!r}")
        return
    exchange.json(row)


def session_children(exchange: Exchange, session_id: str) -> None:
    if not _is_known(exchange, session_id):
        exchange.error(404, f"unknown session {session_id!r}")
        return
    manifests = exchange.app.sessions.catalog.list_all()
    exchange.json({"children": exchange.app.background_work.child_rows(manifests, session_id)})


def session_runs(exchange: Exchange, session_id: str) -> None:
    if not _is_known(exchange, session_id):
        exchange.error(404, f"unknown session {session_id!r}")
        return
    exchange.json({"runs": exchange.app.background_work.run_rows(session_id)})


def session_run_stop(exchange: Exchange, session_id: str, run_id: str) -> None:
    if not _is_known(exchange, session_id):
        exchange.error(404, f"unknown session {session_id!r}")
        return
    try:
        rows = exchange.app.background_work.stop_run(session_id, run_id)
    except KeyError:
        exchange.error(404, f"unknown run {run_id!r} in session {session_id!r}")
        return
    exchange.json({"runs": rows})
