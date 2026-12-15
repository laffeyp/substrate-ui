# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 217e — PATCH /api/session/<id> accepts `tools`.

The daemon promotes `tools` from `_NOT_YET` to `_PATCHABLE`. A patched
tool allow-list persists on the manifest and reaches the next
`Runtime.resume` via `topology_from_manifest`.
Empty list → no restriction (every tool). Non-list → 400.

"""

from __future__ import annotations

from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation import from_manifest  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _request(url: str, method: str, body: dict | None = None) -> tuple[int, dict]:
    return call(method, url, body, timeout=15)


def _create(base: str, workspace: Path) -> str:
    _s, body = _request(
        base + "/api/session",
        "POST",
        {"driver": "deterministic", "workspace": str(workspace)},
    )
    return body["session_id"]


def test_patch_tools_lands_on_manifest(app: server.App, base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, _body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"tools": ["read_file", "grep"]},
    )
    assert status == 200
    manifest = app.sessions.catalog.get(sid)
    assert manifest.tools == ("read_file", "grep")


def test_patch_tools_empty_list_means_unrestricted(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp")
    _request(base + f"/api/session/{sid}", "PATCH", {"tools": ["read_file"]})
    status, _body = _request(base + f"/api/session/{sid}", "PATCH", {"tools": []})
    assert status == 200
    manifest = app.sessions.catalog.get(sid)
    assert manifest.tools is None


def test_patch_tools_next_turn_sees_restricted_suite(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _create(base, tmp_path / "wsp")
    _request(base + f"/api/session/{sid}", "PATCH", {"tools": ["list_dir", "read_file"]})
    manifest = app.sessions.catalog.get(sid)
    assert manifest.tools == ("list_dir", "read_file")
    captured: dict = {}
    monkeypatch.setattr(
        from_manifest,
        "session_topology",
        lambda config: captured.update(tools=config.tools) or (lambda b: None),
    )
    topology_from_manifest(app.opening, manifest, None)
    assert set(captured["tools"]) == {"list_dir", "read_file"}


def test_patch_tools_non_list_returns_400(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"tools": "read_file"},
    )
    assert status == 400
    assert "tools" in body["error"]
