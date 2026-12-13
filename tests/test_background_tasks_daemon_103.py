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


import server  # noqa: E402
from orchestration.opening.tool_set import narrowed_suite  # noqa: E402
from daemon.sessions import lifecycle  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


def _manifest(tmp_path: Path, sid: str, tools: tuple[str, ...] | None) -> SimpleNamespace:
    return SimpleNamespace(session_id=sid, workspace=str(tmp_path), tools=tools)


def test_allow_list_with_bash_brings_the_task_tools(app: server.App, tmp_path: Path) -> None:
    names = set(
        narrowed_suite(_manifest(tmp_path, "s_x", ("bash", "read_file")), app.background_work.tasks)
    )
    assert names == {"bash", "bash_output", "bash_stop", "bash_tasks", "read_file"}
    assert "bash_output" not in narrowed_suite(
        _manifest(tmp_path, "s_x", ("read_file",)), app.background_work.tasks
    )


def test_session_tools_own_tasks_by_session_id_and_quit_stops_them(
    app: server.App, tmp_path: Path, request: pytest.FixtureRequest
) -> None:
    app.sessions = make_registry(base=tmp_path / "sessions")
    app.background_work.register_end_cleanups(app.sessions.end_callbacks)
    tasks = app.background_work.tasks
    tools = narrowed_suite(_manifest(tmp_path, "s_00000000000000aa", None), tasks)
    r = tools["bash"].run(tools["bash"].args_type("sleep 30", run_in_background=True))
    task = tasks.get("s_00000000000000aa", r["task_id"])
    request.addfinalizer(lambda: tasks.stop_owner("s_00000000000000aa", "test teardown"))
    assert tools["bash_tasks"].run(tools["bash_tasks"].args_type())[0]["task_id"] == r["task_id"]
    outcome = lifecycle.shutdown_all_sessions(app, per_session_timeout=5.0)
    assert outcome["background_stopped"] >= 1
    assert task.poll() == "stopped" and task.stopped_because == "the app quit"
