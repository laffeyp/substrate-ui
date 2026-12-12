# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/tasks`, `/runs` and `/children` answer from the daemon's tables; see tests/_reread.py."""

from __future__ import annotations

import hashlib
import os
import sys
import time
from pathlib import Path

import pytest
from _reread import Busy, trace_mark, frames_of_kind, traced_refusals, wait_for
from _serving import call, serving

import server
from daemon import paths
from daemon.drivers import cli_versions
from daemon.sessions import build as sessions_build
from signals_gen import ApiRefusedArea
from substrate_boundary import build, workspace

# A CLI that sleeps before it answers, so a build is still running when the test reads its row.
_SLEEPS = [
    sys.executable,
    "-c",
    "import json, time; time.sleep(30); print(json.dumps({'type': 'result', 'result': 'late', 'usage': {}}))",
]


# ---------------------------------------------------------------- tasks


def test_tasks_answer_one_row_per_background_command_in_start_order(busy: Busy) -> None:
    status, body = call("GET", busy.url("tasks"))
    assert status == 200
    assert list(body) == ["tasks"]
    rows = body["tasks"]
    out_dir = (
        Path(os.environ["SUBSTRATE_HOME"])
        / "bash"
        / hashlib.sha1(busy.sid.encode(), usedforsecurity=False).hexdigest()[:16]
    )
    assert [r["command"] for r in rows] == ["echo hi", "sleep 600", "sleep 601"]
    assert [r["task_id"] for r in rows] == [o["task_id"] for o in busy.tasks_started]
    for row in rows:
        # Nine keys, in this order.
        assert list(row) == [
            "task_id",
            "command",
            "status",
            "exit",
            "stopped_because",
            "pid",
            "runtime_s",
            "stdout_file",
            "stderr_file",
        ]
        assert row["stdout_file"] == str(out_dir / f"{row['task_id']}.out")
        assert row["stderr_file"] == str(out_dir / f"{row['task_id']}.err")
    # The pid and the paths are the ones the start's ToolResult holds.
    assert [r["pid"] for r in rows] == [o["pid"] for o in busy.tasks_started]
    assert [(r["stdout_file"], r["stderr_file"]) for r in rows] == [
        (o["stdout_file"], o["stderr_file"]) for o in busy.tasks_started
    ]
    exited, running, stopped = rows
    assert (exited["status"], exited["exit"], exited["stopped_because"]) == ("exited", 0, None)
    assert (running["status"], running["exit"], running["stopped_because"]) == (
        "running",
        None,
        None,
    )
    assert (stopped["status"], stopped["exit"], stopped["stopped_because"]) == (
        "stopped",
        None,
        "stopped from the app",
    )
    # A task that ended reports what its BackgroundTaskEnded frame holds; the one still running has
    # none.
    ended = {
        f["payload"]["task_id"]: f["payload"]
        for f in frames_of_kind(busy.frames, "BackgroundTaskEnded")
    }
    assert set(ended) == {exited["task_id"], stopped["task_id"]}
    for row in (exited, stopped):
        frame = ended[row["task_id"]]
        assert row["runtime_s"] == frame["runtime_s"]
        assert (row["status"], row["exit"], row["stopped_because"], row["command"]) == (
            frame["status"],
            frame["exit"],
            frame["stopped_because"],
            frame["command"],
        )
    # A task still running reports a runtime that grows; every other field of every row stays.
    assert isinstance(running["runtime_s"], float)
    time.sleep(0.15)
    _status, later = call("GET", busy.url("tasks"))
    assert later["tasks"][0] == exited and later["tasks"][2] == stopped
    assert later["tasks"][1]["runtime_s"] > running["runtime_s"]
    assert {k: v for k, v in later["tasks"][1].items() if k != "runtime_s"} == {
        k: v for k, v in running.items() if k != "runtime_s"
    }


def test_tasks_of_a_session_with_none_and_of_one_the_daemon_does_not_know(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = trace_mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/tasks")
        assert (status, body) == (200, {"tasks": []})
        status, body = call("GET", f"{base}/api/session/s_nope/tasks")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert traced_refusals(mark) == [(ApiRefusedArea.TASKS, 404)]
    # No registry yet: every session is unknown.
    with serving(server.App()) as base:
        status, body = call("GET", f"{base}/api/session/s_nope/tasks")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})


# ---------------------------------------------------------------- runs


def test_runs_answer_the_build_the_session_started(busy: Busy) -> None:
    status, body = call("GET", busy.url("runs"))
    assert status == 200
    assert list(body) == ["runs"]
    (started,) = frames_of_kind(busy.frames, "TopologyRunStarted")
    (ended,) = frames_of_kind(busy.frames, "TopologyRunEnded")
    run_id = started["payload"]["run_id"]
    assert run_id.startswith("r_") and ended["payload"]["run_id"] == run_id
    home = Path(os.environ["SUBSTRATE_HOME"])
    assert body["runs"] == [
        {
            "run_id": run_id,
            "topology": "build",
            "sessions": [
                {
                    "session_id": f"s_{run_id}",
                    "role": "worker",
                    "record_root": str(home / "sessions" / "runs" / run_id),
                }
            ],
            "running": False,
            "outcome": "done",
        }
    ]
    # Each field of the row is a field of the start frame (sessions) or the end frame (outcome).
    row = body["runs"][0]
    assert list(row) == ["run_id", "topology", "sessions", "running", "outcome"]
    assert row["sessions"] == started["payload"]["sessions"]
    assert (row["topology"], row["outcome"]) == (
        started["payload"]["topology"],
        ended["payload"]["outcome"],
    )
    # The tool call's result names the same run, and the end frame is written by a later model step.
    (build_result,) = [
        f for f in frames_of_kind(busy.frames, "ToolResult") if f["payload"]["tool"] == "build"
    ]
    assert build_result["payload"]["output"]["run_id"] == run_id
    assert ended["seq"] > started["seq"]


def test_a_run_that_is_still_working_answers_running_with_no_outcome_then_stopped(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = tmp_path / "sessions"
    sessions.mkdir()
    monkeypatch.setattr(paths, "sessions_base", lambda: sessions)
    monkeypatch.setattr(cli_versions, "cli_command", lambda app, name, version=None: list(_SLEEPS))
    app.install_registry(base=sessions)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    workspace.ensure_repository(repo)
    caller = app.registry.create(  # type: ignore[union-attr]
        session_id="s_caller_654",
        name=None,
        driver="claude",
        workspace=str(repo),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    run_id, _branch = sessions_build._start_build(app, caller, build.Card(task="look at a.py"))
    row = {
        "run_id": run_id,
        "topology": "build",
        "sessions": [
            {
                "session_id": f"s_{run_id}",
                "role": "worker",
                "record_root": str(sessions / "runs" / run_id),
            }
        ],
    }
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_caller_654/runs")
        assert (status, body) == (200, {"runs": [{**row, "running": True, "outcome": None}]})
        status, stopped = call("POST", f"{base}/api/session/s_caller_654/runs/{run_id}/stop", {})
        assert status == 200
        wait_for(lambda: not app.runs.running("s_caller_654", run_id), "the stop ended the build")
        status, body = call("GET", f"{base}/api/session/s_caller_654/runs")
        assert (status, body) == (200, {"runs": [{**row, "running": False, "outcome": "stopped"}]})
        assert list(stopped) == ["runs"] and stopped["runs"][0]["run_id"] == run_id
    app.runs.drain_ended("s_caller_654")


def test_runs_of_a_session_with_none_and_of_one_the_daemon_does_not_know(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = trace_mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/runs")
        assert (status, body) == (200, {"runs": []})
        status, body = call("GET", f"{base}/api/session/s_nope/runs")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert traced_refusals(mark) == [(ApiRefusedArea.RUNS, 404)]


# ---------------------------------------------------------------- children


def test_children_answer_the_delegate_children_oldest_first(busy: Busy) -> None:
    status, body = call("GET", busy.url("children"))
    assert status == 200
    assert list(body) == ["children"]
    delegated = [
        f["payload"]["output"]
        for f in frames_of_kind(busy.frames, "ToolResult")
        if f["payload"]["tool"] == "delegate"
    ]
    assert len(delegated) == 2
    rows = body["children"]
    # The order is the order the calls ran; the ids are the ones the calls returned.
    assert [r["session_id"] for r in rows] == [d["session_id"] for d in delegated]
    for row, result in zip(rows, delegated, strict=True):
        assert list(row) == ["session_id", "name", "driver", "created_at"]
        assert (row["name"], row["driver"]) == (None, "deterministic")
        manifest = busy.app.registry.get(row["session_id"])  # type: ignore[union-attr]
        assert manifest.composite_of == busy.sid
        assert row["created_at"] == manifest.created_at and isinstance(row["created_at"], float)
        assert result["child_root"].endswith(f"{row['session_id']}/record")
    assert rows[0]["created_at"] < rows[1]["created_at"]
    # A child's own children are not listed under its parent.
    status, own = call("GET", f"{busy.base}/api/session/{rows[0]['session_id']}/children")
    assert (status, own) == (200, {"children": []})


def test_children_of_an_unknown_session_and_of_one_with_none(
    app: server.App, tmp_path: Path
) -> None:
    app.install_registry(base=tmp_path / "sessions")
    mark = trace_mark()
    with serving(app) as base:
        _s, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        status, body = call("GET", f"{base}/api/session/{made['session_id']}/children")
        assert (status, body) == (200, {"children": []})
        status, body = call("GET", f"{base}/api/session/s_nope/children")
        assert (status, body) == (404, {"error": "unknown session 's_nope'"})
    assert traced_refusals(mark) == [(ApiRefusedArea.CHILDREN, 404)]
