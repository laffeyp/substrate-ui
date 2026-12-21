# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 216 — /turn returns 410 for a session that was live and is now gone.

A DELETEd session (manifest gone, record dir kept) answers /turn with 410
    {"ok": False, "status": "ended", "error": SESSION_DELETED}.
An ENDED session resumes instead (Architect ruling 2026-09-25; it answered 410 before).

A never-existed session still returns 404 with "unknown session_id".

"""

from __future__ import annotations

from pathlib import Path

from support.serving import call_raw  # noqa: E402

import server  # noqa: E402
from backend.sessions.lifecycle import SESSION_DELETED  # noqa: E402
from support.serving import create_session
from support.serving import post


def _delete(url: str) -> int:
    status, payload = call_raw("DELETE", url, timeout=15)
    return status


def test_turn_after_delete_returns_410_not_404(base: str, tmp_path: Path) -> None:
    sid = create_session(base, tmp_path / "wsp", "gone")
    post(base + f"/api/session/{sid}/turn", {"text": "priming"})
    assert _delete(base + f"/api/session/{sid}") == 204
    status, body = post(base + f"/api/session/{sid}/turn", {"text": "too late"})
    assert status == 410
    assert body == {
        "ok": False,
        "status": "ended",
        "error": SESSION_DELETED,
    }


def test_turn_after_end_resumes_the_session(app: server.App, base: str, tmp_path: Path) -> None:
    sid = create_session(base, tmp_path / "wsp", "ended")
    post(base + f"/api/session/{sid}/turn", {"text": "priming"})
    post(base + f"/api/session/{sid}/end", None)
    status, body = post(base + f"/api/session/{sid}/turn", {"text": "again"})
    assert status == 200, body
    assert body.get("status") == "parked", body
    assert app.sessions.catalog.get(sid).status == "parked"


def test_turn_on_never_existed_session_still_returns_404(base: str) -> None:
    status, body = post(base + "/api/session/s_never_born/turn", {"text": "hi"})
    assert status == 404
    assert "unknown session_id" in body["error"]
