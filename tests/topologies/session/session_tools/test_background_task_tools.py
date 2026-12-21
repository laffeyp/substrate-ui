# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session owns its background tasks, and that a list of tools with `bash` brings the
three tools for tasks."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest


import server  # noqa: E402
from topologies.session.session_tools.assembly import narrowed_suite  # noqa: E402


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


def test_session_tools_own_tasks_by_session_id(
    app: server.App, tmp_path: Path, request: pytest.FixtureRequest
) -> None:
    tasks = app.background_work.tasks
    tools = narrowed_suite(_manifest(tmp_path, "s_00000000000000aa", None), tasks)
    request.addfinalizer(lambda: tasks.stop_owner("s_00000000000000aa", "test teardown"))

    started = tools["bash"].run(tools["bash"].args_type("sleep 30", run_in_background=True))

    listed = tools["bash_tasks"].run(tools["bash_tasks"].args_type())
    assert listed[0]["task_id"] == started["task_id"]
    assert tasks.get("s_00000000000000aa", started["task_id"]).poll() == "running"
