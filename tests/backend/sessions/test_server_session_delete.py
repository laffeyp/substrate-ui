# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a deleted session loses its manifest and its name, keeps its record, and frees the
name for another."""

from __future__ import annotations

import json
from pathlib import Path

from support.serving import call_raw  # noqa: E402
from substrate import read_record  # noqa: E402

import server  # noqa: E402
from backend.sessions.lifecycle import SESSION_DELETED  # noqa: E402
from support.serving import create_session
from support.serving import post


def _delete(url: str) -> tuple[int, bytes]:
    status, payload = call_raw("DELETE", url, timeout=15)
    return status, payload


def test_delete_returns_204_and_removes_manifest(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid = create_session(base, tmp_path / "wsp", name="deletable")
    manifest_path = tmp_path / "sessions" / sid / "manifest.json"
    assert manifest_path.exists()
    status, _body = _delete(base + f"/api/session/{sid}")
    assert status == 204
    assert not manifest_path.exists()
    assert app.sessions.catalog.get(sid) is None
    assert app.sessions.names.by_name("deletable") is None


def test_delete_leaves_the_record_directory_intact(base: str, tmp_path: Path) -> None:
    sid = create_session(base, tmp_path / "wsp", name="audited")
    post(base + f"/api/session/{sid}/turn", {"text": "hi"})
    record_root = tmp_path / "sessions" / sid / "record"
    assert record_root.exists()
    envs_before = list(read_record(record_root))
    assert envs_before, "expected the turn to have written at least one envelope"

    _status, _ = _delete(base + f"/api/session/{sid}")

    assert not (tmp_path / "sessions" / sid / "manifest.json").exists()
    assert record_root.exists()
    envs_after = list(read_record(record_root))
    assert envs_after == envs_before


def test_delete_on_unknown_session_returns_404(base: str) -> None:
    status, body = _delete(base + "/api/session/s_nonexistent")
    assert status == 404
    payload = json.loads(body)
    assert "unknown session_id" in payload["error"]


def test_post_turn_on_deleted_session_returns_410(base: str, tmp_path: Path) -> None:
    sid = create_session(base, tmp_path / "wsp")
    _delete(base + f"/api/session/{sid}")
    status, body = post(base + f"/api/session/{sid}/turn", {"text": "hi"})
    assert status == 410
    assert body["error"] == SESSION_DELETED


def test_deleted_name_can_be_reused_by_a_new_session(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid1 = create_session(base, tmp_path / "wsp1", name="recycled")
    _delete(base + f"/api/session/{sid1}")
    sid2 = create_session(base, tmp_path / "wsp2", name="recycled")
    assert sid2 != sid1
    assert app.sessions.names.by_name("recycled") == sid2
