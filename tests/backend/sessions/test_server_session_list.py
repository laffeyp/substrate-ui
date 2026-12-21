# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the list of sessions sorts them by their status, with the fields of each."""

from __future__ import annotations

import json
import re
from typing import Any

import server
from signals_gen import Signal
from support.server_trace import trace_mark, trace_records
from support.serving import call, scratch_ws


def _listed(base: str) -> dict[str, Any]:
    status, answer = call("GET", base + "/api/session", timeout=15)
    assert status < 400, (status, answer)
    assert isinstance(answer, dict)
    return answer


def _create(app: server.App, session_id: str, name: str) -> None:
    app.sessions.catalog.create(
        session_id=session_id,
        name=name,
        driver="deterministic",
        workspace=scratch_ws("w"),
        workspace_shape="flat",
        bundle=None,
        seed="x",
    )


def test_empty_registry_returns_empty_buckets(base: str) -> None:
    assert _listed(base) == {"live": [], "parked": [], "ended": [], "interrupted": []}


def test_running_session_lands_in_live_bucket(app: server.App, base: str) -> None:
    _create(app, "s_A", "a")
    listed = _listed(base)
    assert len(listed["live"]) == 1
    entry = listed["live"][0]
    assert entry["session_id"] == "s_A"
    assert entry["name"] == "a"
    assert entry["driver"] == "deterministic"
    assert entry["workspace_shape"] == "flat"
    assert entry["record"].endswith("/record")
    assert listed["parked"] == []
    assert listed["ended"] == []


def test_manifests_bucket_by_status(app: server.App, base: str) -> None:
    for session_id, name, status in (
        ("s_P", "parked-one", "parked"),
        ("s_E", "ended-one", "ended"),
        ("s_I", "torn-one", "interrupted"),
    ):
        _create(app, session_id, name)
        app.sessions.catalog.update(session_id, status=status)
    listed = _listed(base)
    assert [entry["session_id"] for entry in listed["parked"]] == ["s_P"]
    assert [entry["session_id"] for entry in listed["ended"]] == ["s_E"]
    assert [entry["session_id"] for entry in listed["interrupted"]] == ["s_I"]
    assert listed["live"] == []


def test_response_carries_created_at_timestamp(app: server.App, base: str) -> None:
    _create(app, "s_T", "timed")
    created_at = _listed(base)["live"][0]["created_at"]
    assert isinstance(created_at, (int, float))
    assert created_at > 0


def test_by_workspace_without_path_is_refused_by_its_function(base: str) -> None:
    mark = trace_mark()
    status, answer = call("GET", base + "/api/sessions/by-workspace", timeout=15)
    assert status == 400
    assert "path=<workspace> required" in json.dumps(answer)
    refused = [
        record["payload"] for record in trace_records(mark) if record["name"] == Signal.API_REFUSED
    ]
    assert len(refused) == 1
    assert re.fullmatch(r"sessions_by_workspace:\d+", refused[0]["cause"])
