# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The owner of a session's tasks and held runs: the task listing and stop, the children listing,
and the stop its end callbacks make."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord
from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from substrate.testing_support.tool_arguments import positional
from substrate_tools.shell_tool import Bash, bash


def _start_task(work: BackgroundWork, session_id: str, tmp_path: Path) -> str:
    started = bash(tmp_path, session_id, work.tasks, positional(Bash, ["sleep 30", None, True]))
    return str(started["task_id"])


def test_a_task_is_listed_by_its_session_and_stopped_by_id(tmp_path: Path) -> None:
    work = BackgroundWork()
    task_id = _start_task(work, "s_00000000000000f1", tmp_path)
    _start_task(work, "s_00000000000000f2", tmp_path)
    try:
        rows = work.task_rows("s_00000000000000f1")
        assert [row["task_id"] for row in rows] == [task_id]
        stopped = work.stop_task("s_00000000000000f1", task_id)
        assert stopped["status"] == "stopped"
        assert stopped["stopped_because"] == "stopped from the app"
        assert work.stop_task("s_00000000000000f1", task_id)["status"] == "stopped"
        with pytest.raises(KeyError):
            work.stop_task("s_00000000000000f1", "bg_nope")
        with pytest.raises(KeyError):
            work.stop_task("s_00000000000000f2", task_id)
    finally:
        work.stop_all_tasks("test teardown")


def test_stop_all_tasks_counts_the_running_ones(tmp_path: Path) -> None:
    work = BackgroundWork()
    _start_task(work, "s_00000000000000f3", tmp_path)
    _start_task(work, "s_00000000000000f4", tmp_path)
    assert work.stop_all_tasks("the app quit") == 2
    assert work.stop_all_tasks("the app quit") == 0


def test_a_run_unknown_to_its_session_raises_key_error() -> None:
    work = BackgroundWork()
    assert work.run_rows("s_00000000000000f5") == []
    with pytest.raises(KeyError):
        work.stop_run("s_00000000000000f5", "r_none")


def test_the_end_callbacks_stop_the_sessions_tasks_and_runs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    work = BackgroundWork()
    callbacks = EndCallbacks()
    work.register_end_cleanups(callbacks)
    stopped_runs: list[str] = []
    monkeypatch.setattr(
        work.runs, "stop_runs_of", lambda parent: stopped_runs.append(parent.session_id) or 0
    )
    task_id = _start_task(work, "s_00000000000000f6", tmp_path)
    other_id = _start_task(work, "s_00000000000000f7", tmp_path)
    try:
        callbacks.run("s_00000000000000f6", "its session ended")
        task = work.tasks.get("s_00000000000000f6", task_id)
        assert task.poll() == "stopped" and task.stopped_because == "its session ended"
        assert work.tasks.get("s_00000000000000f7", other_id).poll() == "running"
        assert stopped_runs == ["s_00000000000000f6"]
    finally:
        work.stop_all_tasks("test teardown")


def test_children_come_oldest_first_with_their_name_driver_and_time() -> None:
    def manifest(session_id: str, parent: str | None, created_at: float) -> Any:
        return SimpleNamespace(
            session_id=session_id,
            run_record=RunRecord(Path(session_id), None if parent is None else ParentLink(parent)),
            created_at=created_at,
            name=f"n-{session_id}",
            driver="deterministic",
        )

    manifests = [
        manifest("s_b", "s_p", 2.0),
        manifest("s_a", "s_p", 1.0),
        manifest("s_c", "s_a", 3.0),
        manifest("s_p", None, 0.5),
    ]
    assert BackgroundWork.child_rows(manifests, "s_p") == [
        {"session_id": "s_a", "name": "n-s_a", "driver": "deterministic", "created_at": 1.0},
        {"session_id": "s_b", "name": "n-s_b", "driver": "deterministic", "created_at": 2.0},
    ]
    assert BackgroundWork.child_rows(manifests, "s_b") == []
