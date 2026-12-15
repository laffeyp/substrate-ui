# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 182: the caller's runs over HTTP. `GET /api/session/<id>/runs` lists them and
`POST /api/session/<id>/runs/<run_id>/stop` stops one. The run here is a build whose model is a
stand-in CLI that sleeps, so the run is still working when the stop arrives."""

from __future__ import annotations

import sys
import time
from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402

import server  # noqa: E402
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management import state_folders  # noqa: E402
from topologies.session.build_and_review_runs import start as run_starters  # noqa: E402

_SLEEPS = [
    sys.executable,
    "-c",
    "import json, time; time.sleep(30); print(json.dumps({'type': 'result', 'result': 'late', 'usage': {}}))",
]


def test_the_caller_lists_and_stops_a_running_build(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from topologies.session.build_and_review_runs import build
    from topologies.session.workspace_access import git_rules as workspace

    sb = tmp_path / "sessions"
    sb.mkdir()
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sb)
    monkeypatch.setattr(app.cli_versions, "command", lambda name, version=None: list(_SLEEPS))
    app.install_registry(base=sb)
    repo = tmp_path / "repo"
    repo.mkdir()
    (repo / "a.py").write_text("x = 1\n")
    workspace.ensure_repository(repo)
    caller = app.sessions.catalog.create(
        session_id="s_caller_182",
        name=None,
        driver="claude",
        workspace=str(repo),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    run_id, _branch = run_starters.start_build(
        caller,
        build.Card(task="look at a.py"),
        runs=app.background_work.runs,
        tasks=app.background_work.tasks,
        responders=app.responders,
        ollama_probe=app.ollama_probe,
        context_cache=app.responders.context_cache,
    )
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/session/s_caller_182/runs")
        assert status == 200 and body["runs"][0]["run_id"] == run_id and body["runs"][0]["running"]
        status, body = call("POST", f"{base}/api/session/s_caller_182/runs/{run_id}/stop", {})
        assert status == 200, body
        deadline = time.monotonic() + 20
        while app.background_work.runs.running(ParentLink("s_caller_182"), run_id):
            assert time.monotonic() < deadline, "the stop did not end the build"
            time.sleep(0.05)
        status, body = call("GET", f"{base}/api/session/s_caller_182/runs")
        assert body["runs"][0]["outcome"] == "stopped"
        status, body = call("POST", f"{base}/api/session/s_caller_182/runs/r_none/stop", {})
        assert status == 404
    (ended,) = app.background_work.runs.drain_ended(ParentLink("s_caller_182"))
    assert ended.outcome.value == "stopped"
