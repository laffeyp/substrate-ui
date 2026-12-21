# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The server's faults outside a request (vocabulary v0.24, P-0.24-FAULTS), read from the trace the
test session keeps on (tests/conftest.py): a background topology run that raises writes RUN_FAULTED
with its run id; an exception that escapes a thread writes SERVER_UNCAUGHT and still reaches the
hook that was there before, so Python prints it as it did."""

from __future__ import annotations

import json
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest
import launch
import topologies
from _serving import call, serving
from launch import one_shot_runs

import server
from backend import trace
from topologies.session.session_management import state_folders
from backend.trace import fault_where, install_fault_hooks

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"


def _mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def _since(mark: int) -> list[dict[str, Any]]:
    return [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]


def test_a_background_run_that_raises_writes_run_faulted(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sessions)
    sessions.mkdir(parents=True)
    app.install_registry(base=sessions)
    app.applications.load()

    class Planted:
        def __init__(self, _root: Any, **_keywords: Any) -> None:
            pass

        async def run(self, *_a: Any, **_k: Any) -> Any:
            raise RuntimeError("planted by test_server_faults")

    monkeypatch.setattr(one_shot_runs, "Runtime", Planted)
    mark = _mark()
    with serving(app) as base:
        status, body = call(
            "POST",
            base + "/api/topology/best_of_n_verified/run",
            {
                "inputs": {
                    "task": "double 3",
                    "drafter_model": "deterministic",
                    "verify_model": "deterministic",
                    "n": 2,
                    "max_rounds": 1,
                },
                "await_completion": False,
            },
            timeout=30,
        )
        assert status == 200, body
        run_id = body["run_id"]
        deadline = time.time() + 15
        while time.time() < deadline:
            _, poll = call("GET", base + f"/api/topology/best_of_n_verified/status?run_id={run_id}")
            if poll["status"] == "failed":
                break
            time.sleep(0.1)
        assert poll["status"] == "failed", poll
    faulted = [r["payload"] for r in _since(mark) if r["name"] == "RUN_FAULTED"]
    assert faulted == [{"run_id": run_id, "error_type": "RuntimeError", "where": "_run_background"}]
    assert "planted" not in json.dumps(_since(mark))


def test_an_exception_that_escapes_a_thread_writes_server_uncaught(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    heard: list[str] = []
    monkeypatch.setattr(threading, "excepthook", lambda a: heard.append(type(a.exc_value).__name__))
    monkeypatch.setattr(sys, "excepthook", lambda k, v, tb: heard.append("main:" + k.__name__))
    install_fault_hooks()
    mark = _mark()

    def boom() -> None:
        raise LookupError("planted by test_server_faults")

    t = threading.Thread(target=boom, name="planted-thread")
    t.start()
    t.join()
    try:
        raise KeyError("planted")
    except KeyError:
        sys.excepthook(*sys.exc_info())  # type: ignore[arg-type]
    recs = [r["payload"] for r in _since(mark) if r["name"] == "SERVER_UNCAUGHT"]
    assert recs == [
        {"thread": "planted-thread", "error_type": "LookupError", "where": "unknown"},
        {"thread": "MainThread", "error_type": "KeyError", "where": "unknown"},
    ]
    assert heard == ["LookupError", "main:KeyError"], "the hooks before still run"


def _raise_from(filename: str) -> BaseException:
    source = "def probe_function():\n    raise ValueError('probe')\n"
    namespace: dict[str, Any] = {}
    exec(compile(source, filename, "exec"), namespace)  # noqa: S102 - a fixed two-line probe
    try:
        namespace["probe_function"]()
    except ValueError as exc:
        return exc
    raise AssertionError("the probe did not raise")


def test_fault_where_names_a_function_in_a_file_under_daemon(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon_dir = str(tmp_path / "daemon") + os.sep
    monkeypatch.setattr(trace, "_DAEMON_DIR", daemon_dir)
    exc = _raise_from(daemon_dir + "probe.py")
    assert fault_where(exc) == "probe_function"


def test_the_folders_whose_frames_count_are_the_daemon_and_orchestration_packages() -> None:
    assert trace._DAEMON_DIR == str(Path(trace.__file__).resolve().parent) + os.sep
    assert trace._TOPOLOGIES_DIR == str(Path(topologies.__file__).resolve().parent) + os.sep
    assert trace._LAUNCH_DIR == str(Path(launch.__file__).resolve().parent) + os.sep


def test_fault_where_names_a_function_in_a_file_under_orchestration(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    orchestration_dir = str(tmp_path / "topologies") + os.sep
    monkeypatch.setattr(trace, "_TOPOLOGIES_DIR", orchestration_dir)
    exc = _raise_from(orchestration_dir + "probe.py")
    assert fault_where(exc) == "probe_function"


def test_fault_where_names_the_deepest_function_between_the_route_and_the_fault(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    daemon_dir = str(tmp_path / "daemon") + os.sep
    orchestration_dir = str(tmp_path / "topologies") + os.sep
    monkeypatch.setattr(trace, "_DAEMON_DIR", daemon_dir)
    monkeypatch.setattr(trace, "_TOPOLOGIES_DIR", orchestration_dir)
    inner: dict[str, Any] = {}
    exec(  # noqa: S102 - a fixed probe
        compile(
            "def deep_function():\n    raise ValueError('probe')\n",
            orchestration_dir + "deep.py",
            "exec",
        ),
        inner,
    )
    outer: dict[str, Any] = {"deep_function": inner["deep_function"]}
    exec(  # noqa: S102 - a fixed probe
        compile(
            "def route_function():\n    deep_function()\n", daemon_dir + "route_probe.py", "exec"
        ),
        outer,
    )
    try:
        outer["route_function"]()
    except ValueError as exc:
        assert fault_where(exc) == "deep_function"
    else:
        raise AssertionError("the probe did not raise")


def test_fault_where_ignores_a_file_outside_server_and_daemon(tmp_path: Path) -> None:
    exc = _raise_from(str(tmp_path / "elsewhere" / "probe.py"))
    assert fault_where(exc) == "unknown"
