# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the start of an application's run: to its end, for an unknown name, for an application
that is a session, and without an input it needs."""

from __future__ import annotations

import json
import threading
import time
from pathlib import Path

import pytest
from support.held_topology import held_topology
from support.serving import call, serving  # noqa: E402
from substrate import (
    RUN_FINALISED,
    RUN_STARTED,
    read_record,
)  # noqa: E402
from backend.applications import one_shot_runs  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management import state_folders  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    _sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: _sb)
    app.applications.load()
    with serving(app) as base:
        yield base


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=60)
    return status, payload


def test_best_of_n_verified_dispatch_writes_a_finalised_record(base: str) -> None:
    status, body = _post(
        base + "/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "task": "double 3",
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
                "n": 2,
                "max_rounds": 1,
            }
        },
    )
    assert status == 200, body
    assert body["status"] == "finalised"
    assert body["application"] == "best_of_n_verified"
    record_root = Path(body["record_root"])
    envelopes = list(read_record(record_root))
    assert envelopes, "record has no envelopes after finalise"
    assert envelopes[0]["kind"] == RUN_STARTED
    assert any(env["kind"] == RUN_FINALISED for env in envelopes)


def test_unknown_application_returns_404(base: str) -> None:
    status, body = _post(base + "/api/topology/no-such-app/run", {"inputs": {}})
    assert status == 404
    assert "no-such-app" in json.dumps(body)


def test_session_shape_manifest_returns_400_pointing_at_post_session(base: str) -> None:
    status, body = _post(base + "/api/topology/daily/run", {"inputs": {}})
    assert status == 400
    assert "session" in json.dumps(body).lower()
    assert "POST /api/session" in json.dumps(body)


def test_missing_required_input_returns_400_naming_the_field(base: str) -> None:
    status, body = _post(
        base + "/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
            }
        },
    )
    assert status == 400
    assert "task" in json.dumps(body)


def _record_kinds(record_root: Path) -> list[str]:
    return [str(envelope["kind"]) for envelope in read_record(record_root)]


def test_clear_during_an_awaited_run_keeps_the_record_being_written(
    app: server.App, base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = threading.Event()
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS,
        "best_of_n_verified",
        lambda responders, inputs, folder: held_topology(gate),
    )
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    answers: list[tuple[int, dict]] = []
    caller = threading.Thread(
        target=lambda: answers.append(
            _post(
                base + "/api/topology/best_of_n_verified/run",
                {
                    "inputs": {
                        "task": "held",
                        "drafter_model": "deterministic",
                        "verify_model": "deterministic",
                    },
                    "await_completion": True,
                },
            )
        )
    )
    caller.start()
    try:
        deadline = time.time() + 20
        records: list[Path] = []
        while time.time() < deadline:
            records = sorted(set(state_folders.runs_dir().glob("s_topo_*.record")) - earlier)
            if records and any("HeldFirst" in kind for kind in _record_kinds(records[0])):
                break
            time.sleep(0.05)
        assert records, (answers, earlier, list(state_folders.runs_dir().iterdir()))
        before = _record_kinds(records[0])
        call("POST", base + "/api/runs/clear", None)
        assert records[0].exists()
        assert _record_kinds(records[0]) == before
        held_status, _ = call(
            "GET",
            base + f"/api/topology/best_of_n_verified/status?run_id={records[0].stem}",
        )
        assert held_status == 404
    finally:
        gate.set()
        caller.join(timeout=30)
    assert answers and answers[0][0] == 200, answers
    assert answers[0][1]["status"] == "finalised"
    assert RUN_FINALISED in _record_kinds(Path(answers[0][1]["record_root"]))
    done_status, _ = call(
        "GET",
        base + f"/api/topology/best_of_n_verified/status?run_id={answers[0][1]['run_id']}",
    )
    assert done_status == 404
    assert not app.one_shot_runs.is_live(answers[0][1]["run_id"])
