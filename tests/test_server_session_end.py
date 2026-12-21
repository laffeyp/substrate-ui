# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 215a — POST /api/session/<id>/end ends the session cleanly.

The handler wraps `TurnDispatcher.turn_sync` with a `SessionEndRequested`
resume event. The session topology's `end-on-user-end` trigger fires,
routes through the `session_end` producer, emits `SessionEnded{reason:
"user_end"}`, and `threshold_count("SessionEnded", 1)` finalises the run.
The manifest status transitions to `"ended"`; since the Architect's ruling of 2026-09-25 a
subsequent /turn resumes the same session (it returned 410 before).

Behaviors under test:
  1. POST /end on a live session returns 200 with `status="ended"`, and
     the record's tail carries `SessionEnded{reason: "user_end"}`.
  2. The manifest transitions to `"ended"`; a subsequent /turn resumes and parks.
  3. POST /end on an unknown session_id returns 404.
  4. An optional body `{"source": "..."}` lands on the
     `SessionEndRequested.source` field for the audit trail.

"""

from __future__ import annotations

from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402
from substrate import read_record  # noqa: E402
from substrate_testing.assertions import assert_event  # noqa: E402

import server  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _post_json(url: str, body: dict | None, timeout: float = 30) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=timeout)
    return status, payload


def _create(base: str, workspace: Path, name: str | None = None) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "name": name, "workspace": str(workspace)},
    )
    return body["session_id"]


def test_end_finalises_the_session_and_writes_session_ended(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp", name="closer")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"})
    status, body = _post_json(base + f"/api/session/{sid}/end", None)
    assert status == 200
    assert body["status"] == "ended"
    record_root = Path(body["record"])
    assert_event(record_root, "SessionEnded", reason="user_end")
    envs = list(read_record(record_root))
    assert any(e["kind"] == "substrate.RunFinalised" for e in envs), (
        "RunFinalised missing — the topology's threshold_count did not fire"
    )


def test_manifest_transitions_to_ended_and_next_turn_resumes(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp", name="closed")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "priming"})
    _s, _b = _post_json(base + f"/api/session/{sid}/end", None)
    manifest = app.sessions.catalog.get(sid)
    assert manifest is not None
    assert manifest.status == "ended"
    status, body = _post_json(base + f"/api/session/{sid}/turn", {"text": "again"})
    assert status == 200, body
    assert body.get("status") == "parked", body


def test_end_on_unknown_session_returns_404(base: str) -> None:
    status, body = _post_json(base + "/api/session/s_nonexistent/end", None)
    assert status == 404
    assert "unknown session_id" in body["error"]


def test_source_body_field_lands_on_the_session_end_requested_envelope(
    base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp", name="sourced")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "priming"})
    _s, body = _post_json(base + f"/api/session/{sid}/end", {"source": "cli_slash_exit"})
    record_root = Path(body["record"])
    assert_event(record_root, "SessionEndRequested", source="cli_slash_exit")
    assert_event(record_root, "SessionEnded", reason="user_end")
