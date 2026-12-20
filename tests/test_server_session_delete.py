# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 214b — DELETE /api/session/<id> removes the manifest + by-name entry.

The record directory STAYS. SDD hard rule 12 says the audit trail is the work,
and the record is the durable evidence of what the session did. A user who
wants the record dir gone deletes it by hand under
`~/.substrate/sessions/<session_id>/record/`.

Behaviors under test:
  1. DELETE returns 204; manifest file is gone; by-name entry is gone; a
     subsequent POST /turn returns 410 (sprint 216; the record dir remains).
  2. DELETE on an unknown session_id returns 404 with a typed error.
  3. The record directory survives the delete (audit trail).
  4. A deleted session's name can be reused for a NEW session.

"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from _serving import call, call_raw, serving  # noqa: E402
from substrate_boundary import api  # noqa: E402

import server  # noqa: E402
from daemon.sessions.lifecycle import SESSION_DELETED  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _delete(url: str) -> tuple[int, bytes]:
    status, payload = call_raw("DELETE", url, timeout=15)
    return status, payload


def _post_json(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=30)
    return status, payload


def _create(base: str, workspace: Path, name: str | None = None) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "name": name, "workspace": str(workspace)},
    )
    return body["session_id"]


def test_delete_returns_204_and_removes_manifest(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp", name="deletable")
    manifest_path = tmp_path / sid / "manifest.json"
    assert manifest_path.exists()
    status, _body = _delete(base + f"/api/session/{sid}")
    assert status == 204
    assert not manifest_path.exists()
    assert app.sessions.catalog.get(sid) is None
    assert app.sessions.names.by_name("deletable") is None


def test_delete_leaves_the_record_directory_intact(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp", name="audited")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "hi"})
    record_root = tmp_path / sid / "record"
    assert record_root.exists()
    envs_before = list(api.read_record(record_root))
    assert envs_before, "expected the turn to have written at least one envelope"

    _status, _ = _delete(base + f"/api/session/{sid}")

    assert not (tmp_path / sid / "manifest.json").exists()
    assert record_root.exists()
    envs_after = list(api.read_record(record_root))
    assert envs_after == envs_before


def test_delete_on_unknown_session_returns_404(base: str) -> None:
    status, body = _delete(base + "/api/session/s_nonexistent")
    assert status == 404
    payload = json.loads(body)
    assert "unknown session_id" in payload["error"]


def test_post_turn_on_deleted_session_returns_410(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    _delete(base + f"/api/session/{sid}")
    status, body = _post_json(base + f"/api/session/{sid}/turn", {"text": "hi"})
    assert status == 410
    assert body["error"] == SESSION_DELETED


def test_deleted_name_can_be_reused_by_a_new_session(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid1 = _create(base, tmp_path / "wsp1", name="recycled")
    _delete(base + f"/api/session/{sid1}")
    sid2 = _create(base, tmp_path / "wsp2", name="recycled")
    assert sid2 != sid1
    assert app.sessions.names.by_name("recycled") == sid2
