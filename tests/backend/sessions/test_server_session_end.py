# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the end of a session is recorded with its reason and its source, that its manifest
says so, and that a later turn resumes it."""

from __future__ import annotations

from pathlib import Path

from substrate import read_record  # noqa: E402
from substrate_testing.assertions import assert_event  # noqa: E402

import server  # noqa: E402
from support.serving import create_session
from support.serving import post


def test_end_finalises_the_session_and_writes_session_ended(base: str, tmp_path: Path) -> None:
    sid = create_session(base, tmp_path / "wsp", name="closer")
    post(base + f"/api/session/{sid}/turn", {"text": "hello"})
    status, body = post(base + f"/api/session/{sid}/end", None)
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
    sid = create_session(base, tmp_path / "wsp", name="closed")
    post(base + f"/api/session/{sid}/turn", {"text": "priming"})
    _s, _b = post(base + f"/api/session/{sid}/end", None)
    manifest = app.sessions.catalog.get(sid)
    assert manifest is not None
    assert manifest.status == "ended"
    status, body = post(base + f"/api/session/{sid}/turn", {"text": "again"})
    assert status == 200, body
    assert body.get("status") == "parked", body


def test_end_on_unknown_session_returns_404(base: str) -> None:
    status, body = post(base + "/api/session/s_nonexistent/end", None)
    assert status == 404
    assert "unknown session_id" in body["error"]


def test_source_body_field_lands_on_the_session_end_requested_envelope(
    base: str, tmp_path: Path
) -> None:
    sid = create_session(base, tmp_path / "wsp", name="sourced")
    post(base + f"/api/session/{sid}/turn", {"text": "priming"})
    _s, body = post(base + f"/api/session/{sid}/end", {"source": "cli_slash_exit"})
    record_root = Path(body["record"])
    assert_event(record_root, "SessionEndRequested", source="cli_slash_exit")
    assert_event(record_root, "SessionEnded", reason="user_end")
