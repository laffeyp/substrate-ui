# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The server's tags of a session's end, delete, edit and interrupt, of a one-shot run's start and
finish, of the pair run's two sessions, and of a model probe that fails
(vocabulary 0.87), read from the trace the test session keeps on (tests/conftest.py)."""

from __future__ import annotations

import json
import os
import time
import urllib.error
from pathlib import Path
from typing import Any

import pytest
from _serving import call, serving
from topologies.session.session_management import state_folders
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.session_management.session_catalog.manifest import SessionStatus

import server

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
TAGS = {
    "SESSION_ENDED",
    "SESSION_DELETED",
    "SESSION_EDITED",
    "INTERRUPT_ANSWERED",
    "APPLICATION_RUN_STARTED",
    "APPLICATION_RUN_FINISHED",
    "SESSION_CREATED",
    "MODEL_PROBE_FAILED",
    "API_REFUSED",
}


def _mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def _since(mark: int) -> list[tuple[str, dict[str, Any]]]:
    records = [json.loads(line) for line in TRACE.read_text().splitlines()[mark:]]
    return [(r["name"], r["payload"]) for r in records if r["name"] in TAGS]


@pytest.fixture
def base(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    sessions = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sessions)
    sessions.mkdir(parents=True)
    app.install_registry(base=sessions)
    app.applications.load()
    with serving(app) as url:
        yield url


def _open(url: str) -> str:
    status, body = call("POST", f"{url}/api/session", {"driver": "deterministic", "isolate": True})
    assert status == 200, body
    return str(body["session_id"])


def test_a_session_that_never_ran_is_ended_fresh_and_one_with_a_turn_is_ended(base: str) -> None:
    fresh = _open(base)
    ran = _open(base)
    assert call("POST", f"{base}/api/session/{ran}/turn", {"text": "hello"})[0] == 200
    mark = _mark()
    status, fresh_answer = call("POST", f"{base}/api/session/{fresh}/end", {})
    assert status == 200, fresh_answer
    status, ran_answer = call("POST", f"{base}/api/session/{ran}/end", {})
    assert status == 200, ran_answer
    assert _since(mark) == [
        (
            "SESSION_ENDED",
            {"session_id": fresh, "outcome": "fresh", "seq": fresh_answer["final_seq"]},
        ),
        ("SESSION_ENDED", {"session_id": ran, "outcome": "ended", "seq": ran_answer["final_seq"]}),
    ]
    assert ran_answer["status"] == SessionStatus.ENDED


def test_a_delete_writes_one_tag_and_an_unknown_session_writes_none(base: str) -> None:
    session_id = _open(base)
    mark = _mark()
    assert call("DELETE", f"{base}/api/session/{session_id}")[0] == 204
    assert call("DELETE", f"{base}/api/session/{session_id}")[0] == 404
    assert _since(mark) == [
        ("SESSION_DELETED", {"session_id": session_id, "descendant": False}),
        ("API_REFUSED", {"area": "session", "status": 404, "cause": _since(mark)[1][1]["cause"]}),
    ]


def test_a_patch_names_its_fields_and_a_refused_patch_writes_no_edit(base: str) -> None:
    session_id = _open(base)
    mark = _mark()
    status, body = call(
        "PATCH", f"{base}/api/session/{session_id}", {"per_turn": "be brief", "language": False}
    )
    assert status == 200, body
    assert call("PATCH", f"{base}/api/session/{session_id}", {"workspace": "elsewhere"})[0] == 400
    assert [name for name, _ in _since(mark)] == ["SESSION_EDITED", "API_REFUSED"]
    assert _since(mark)[1][1]["cause"].split(":")[0] == "session_patch"
    assert _since(mark)[0][1] == {"session_id": session_id, "fields": ["language", "per_turn"]}
    assert "be brief" not in TRACE.read_text()


def test_a_patch_names_only_the_fields_that_changed(base: str) -> None:
    session_id = _open(base)
    assert call("PATCH", f"{base}/api/session/{session_id}", {"per_turn": "be brief"})[0] == 200
    mark = _mark()
    status, body = call(
        "PATCH",
        f"{base}/api/session/{session_id}",
        {"per_turn": "be brief", "language": False},
    )
    assert status == 200, body
    assert call("PATCH", f"{base}/api/session/{session_id}", {"per_turn": "be brief"})[0] == 200
    assert _since(mark) == [("SESSION_EDITED", {"session_id": session_id, "fields": ["language"]})]


def _edits_after(mark: int) -> list[tuple[str, dict[str, Any]]]:
    for _ in range(40):
        if any(name == "SESSION_EDITED" for name, _ in _since(mark)):
            break
        time.sleep(0.05)
    return _since(mark)


def test_a_patch_the_server_refuses_after_it_changed_a_field_still_names_that_field(
    base: str,
) -> None:
    session_id = _open(base)
    mark = _mark()
    status, body = call(
        "PATCH", f"{base}/api/session/{session_id}", {"driver": "other", "tools": "not a list"}
    )
    assert status == 400, body
    tags = _edits_after(mark)
    assert [name for name, _ in tags] == ["API_REFUSED", "SESSION_EDITED"]
    assert tags[1][1] == {"session_id": session_id, "fields": ["driver"]}


def test_a_name_collision_after_a_changed_driver_still_names_the_driver(base: str) -> None:
    taken = _open(base)
    session_id = _open(base)
    assert call("PATCH", f"{base}/api/session/{taken}", {"name": "taken"})[0] == 200
    mark = _mark()
    status, body = call(
        "PATCH", f"{base}/api/session/{session_id}", {"driver": "other", "name": "taken"}
    )
    assert status == 409, body
    tags = _edits_after(mark)
    assert [name for name, _ in tags] == ["API_REFUSED", "SESSION_EDITED"]
    assert tags[1][1] == {"session_id": session_id, "fields": ["driver"]}


@pytest.mark.parametrize("tier", ["soft", "hard"])
def test_an_interrupt_with_nothing_running_says_so(base: str, tier: str) -> None:
    session_id = _open(base)
    mark = _mark()
    status, body = call(
        "POST", f"{base}/api/session/{session_id}/interrupt?tier={tier}&max_wait_ms=0"
    )
    assert status == 200, body
    assert _since(mark) == [
        (
            "INTERRUPT_ANSWERED",
            {
                "session_id": session_id,
                "interrupted": body["interrupted"],
                "landed": body["landed"],
                "tier": tier,
                "scope": "session",
            },
        )
    ]


@pytest.mark.parametrize("awaited", [True, False])
def test_a_one_shot_run_is_traced_from_its_start_to_its_finish(base: str, awaited: bool) -> None:
    mark = _mark()
    status, body = call(
        "POST",
        f"{base}/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "task": "double 3",
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
                "n": 2,
                "max_rounds": 1,
            },
            "await_completion": awaited,
        },
        timeout=60,
    )
    assert status == 200, body
    run_id = body["run_id"]
    for _ in range(300):
        names = [name for name, _ in _since(mark)]
        if "APPLICATION_RUN_FINISHED" in names:
            break
        call("GET", f"{base}/api/topology/best_of_n_verified/status?run_id={run_id}")
        time.sleep(0.1)
    tags = _since(mark)
    assert [name for name, _ in tags] == ["APPLICATION_RUN_STARTED", "APPLICATION_RUN_FINISHED"]
    assert tags[0][1] == {"run_id": run_id, "application": "best_of_n_verified", "awaited": awaited}
    finished = tags[1][1]
    assert {k: v for k, v in finished.items() if k != "elapsed_ms"} == {
        "run_id": run_id,
        "application": "best_of_n_verified",
        "status": "finalised",
    }
    assert isinstance(finished["elapsed_ms"], int)


def test_the_pair_run_writes_a_created_tag_for_each_of_its_two_sessions(
    base: str, tmp_path: Path
) -> None:
    mark = _mark()
    status, body = call(
        "POST",
        f"{base}/api/topology/pair_coding/run",
        {
            "inputs": {
                "builder_driver_model": "deterministic",
                "reviewer_driver_model": "deterministic",
                "workspace": str(tmp_path / "pair-ws"),
            }
        },
        timeout=30,
    )
    assert status == 200, body
    created = [p for name, p in _since(mark) if name == "SESSION_CREATED"]
    assert [p["session_id"] for p in created] == [
        body["builder_session_id"],
        body["reviewer_session_id"],
    ]
    assert {p["driver"] for p in created} == {"deterministic"}
    assert {p["continued_from"] for p in created} == {"none"}


def test_a_model_probe_that_fails_is_traced_once_until_it_answers_again(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    reachable = [False]

    def fetch(self: OllamaProbe, name: str) -> dict[str, Any]:
        if not reachable[0]:
            raise urllib.error.URLError("refused")
        return {"details": {"parameter_size": "7B"}, "capabilities": []}

    monkeypatch.setattr(OllamaProbe, "fetch", fetch)
    mark = _mark()
    app.ollama_probe.model_class("first_model")
    app.ollama_probe.model_class("second_model")
    reachable[0] = True
    app.ollama_probe.model_class("third_model")
    reachable[0] = False
    app.ollama_probe.model_class("fourth_model")
    assert _since(mark) == [
        ("MODEL_PROBE_FAILED", {"driver": "first_model", "error_type": "URLError"}),
        ("MODEL_PROBE_FAILED", {"driver": "fourth_model", "error_type": "URLError"}),
    ]
