# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 103 with scripted calls: a background task a model started is read and stopped, and
the port it held is free afterwards. The real-model test asks a model for the same four steps."""

from __future__ import annotations

import socket
import time
from pathlib import Path

from substrate.testing_support.tool_arguments import positional
from substrate.tools.background_tasks import TaskTable
from substrate.tools.shell_tool import (
    Bash,
    BashOutput,
    BashStop,
    bash,
    bash_output,
    bash_stop,
)
from substrate.installation.home import substrate_home

OWNER = "s_scripted_bg_103"
WAIT_SECONDS = 15


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def _port_open(port: int) -> bool:
    with socket.socket() as probe:
        probe.settimeout(0.5)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def _wait_until(condition: object, what: str) -> None:
    end = time.monotonic() + WAIT_SECONDS
    while time.monotonic() < end:
        if condition():  # type: ignore[operator]
            return
        time.sleep(0.05)
    raise AssertionError(f"never happened: {what}")


def test_a_background_server_is_started_read_fetched_and_stopped(tmp_path: Path) -> None:
    port = _free_port()
    (tmp_path / "hello.txt").write_text("HELLO-103\n")
    tasks = TaskTable(substrate_home() / "bash")
    try:
        started = bash(
            tmp_path,
            OWNER,
            tasks,
            positional(Bash, [f"python3 -m http.server {port} --bind 127.0.0.1", None, True]),
        )
        task_id = started["task_id"] if "task_id" in started else tasks.tasks_of(OWNER)[0].task_id
        assert started["status"] == "running"
        _wait_until(lambda: _port_open(port), "the server listens")
        read = bash_output(OWNER, tasks, positional(BashOutput, [task_id]))
        assert read["task_id"] == task_id and read["status"] == "running"
        fetched = bash(
            tmp_path,
            OWNER,
            tasks,
            positional(Bash, [f"curl -s http://127.0.0.1:{port}/hello.txt"]),
        )
        assert fetched["exit"] == 0 and "HELLO-103" in fetched["stdout"]
        stopped = bash_stop(OWNER, tasks, positional(BashStop, [task_id]))
        assert stopped["status"] == "stopped"
        _wait_until(lambda: not _port_open(port), "the port is free")
        assert all(task.poll() != "running" for task in tasks.tasks_of(OWNER))
    finally:
        tasks.stop_owner(OWNER, "test teardown")
