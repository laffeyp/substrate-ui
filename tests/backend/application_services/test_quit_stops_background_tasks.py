# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a quit stops the background tasks of every session."""

from __future__ import annotations

from pathlib import Path

import pytest
import server
from substrate_testing.tool_arguments import positional
from substrate_tools.shell_tool import Bash, bash


@pytest.mark.timeout(30)
def test_a_quit_stops_the_background_tasks(
    app: server.App, tmp_path: Path, request: pytest.FixtureRequest
) -> None:
    tasks = app.background_work.tasks
    owner = "s_00000000000000aa"
    request.addfinalizer(lambda: tasks.stop_owner(owner, "test teardown"))
    started = bash(tmp_path, owner, tasks, positional(Bash, ["sleep 30", None, True]))
    task = tasks.get(owner, started["task_id"])

    outcome = app.program_stop.end_all_runs(per_session_timeout=5.0)

    assert outcome.background_stopped >= 1
    assert task.poll() == "stopped" and task.stopped_because == "the app quit"
