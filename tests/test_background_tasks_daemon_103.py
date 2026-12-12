# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 103: the daemon's side of background commands.

A session's tools own their background tasks by session id; an allow-list naming `bash` brings
the three task tools with it; quitting the app stops every task.
"""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from substrate_boundary import SessionRegistry  # noqa: E402

import server  # noqa: E402
from daemon.sessions import build  # noqa: E402
from daemon.sessions import lifecycle  # noqa: E402


def _manifest(tmp_path: Path, sid: str, tools: tuple[str, ...] | None) -> SimpleNamespace:
    return SimpleNamespace(session_id=sid, workspace=str(tmp_path), tools=tools)


def test_allow_list_with_bash_brings_the_task_tools(app: server.App, tmp_path: Path) -> None:
    names = set(
        build._tools_for_manifest(_manifest(tmp_path, "s_x", ("bash", "read_file")), app.tasks)
    )
    assert names == {"bash", "bash_output", "bash_stop", "bash_tasks", "read_file"}
    assert "bash_output" not in build._tools_for_manifest(
        _manifest(tmp_path, "s_x", ("read_file",)), app.tasks
    )


def test_session_tools_own_tasks_by_session_id_and_quit_stops_them(
    app: server.App, tmp_path: Path, request: pytest.FixtureRequest
) -> None:
    app.registry = SessionRegistry(base=tmp_path / "sessions")
    app.register_session_end_cleanups(app.registry)
    tasks = app.tasks
    tools = build._tools_for_manifest(_manifest(tmp_path, "s_00000000000000aa", None), tasks)
    r = tools["bash"].run(tools["bash"].args_type("sleep 30", run_in_background=True))
    task = tasks.get("s_00000000000000aa", r["task_id"])
    request.addfinalizer(lambda: tasks.stop_owner("s_00000000000000aa", "test teardown"))
    assert tools["bash_tasks"].run(tools["bash_tasks"].args_type())[0]["task_id"] == r["task_id"]
    outcome = lifecycle.shutdown_all_sessions(app, per_session_timeout=5.0)
    assert outcome["background_stopped"] >= 1
    assert task.poll() == "stopped" and task.stopped_because == "the app quit"
