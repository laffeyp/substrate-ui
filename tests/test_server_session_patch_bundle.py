# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 032b — PATCH /api/session/<id> accepts `bundle` mid-session.

The daemon promotes `bundle` from `_NOT_YET` to `_PATCHABLE`. A patched
bundle lands on the manifest and reaches the next `Runtime.resume` via
`build_session_topology_from_manifest`. Unknown bundle → 400 (validated
by `ManifestEdits.set_bundle` via `substrate.bundles.load_bundle`).
Null clears any attached bundle.

"""

from __future__ import annotations

from pathlib import Path

import pytest
from _serving import call, serving, scratch_ws  # noqa: E402

import server  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _request(url: str, method: str, body: dict | None = None) -> tuple[int, dict]:
    return call(method, url, body, timeout=15)


def _create(base: str, workspace: Path, bundle: str | None = None) -> str:
    body: dict = {"driver": "deterministic", "workspace": str(workspace)}
    if bundle is not None:
        body["bundle"] = bundle
    _s, resp = _request(base + "/api/session", "POST", body)
    return resp["session_id"]


def test_patch_bundle_lands_on_manifest(app: server.App, base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"bundle": "pair_coding"},
    )
    assert status == 200, body
    assert body["bundle"] == "pair_coding"
    manifest = app.sessions.catalog.get(sid)
    assert manifest.bundle == "pair_coding"


def test_patch_bundle_null_clears_attached_bundle(
    app: server.App, base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp", bundle="pair_coding")
    manifest = app.sessions.catalog.get(sid)
    assert manifest.bundle == "pair_coding"
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"bundle": None},
    )
    assert status == 200, body
    assert body["bundle"] is None
    manifest = app.sessions.catalog.get(sid)
    assert manifest.bundle is None


def test_patch_bundle_unknown_name_returns_400(app: server.App, base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"bundle": "does-not-exist"},
    )
    assert status == 400, body
    assert "does-not-exist" in body["error"] or "bundle" in body["error"]
    manifest = app.sessions.catalog.get(sid)
    assert manifest.bundle == "standard"


def test_patch_bundle_non_string_non_null_returns_400(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"bundle": 42},
    )
    assert status == 400, body
    assert "bundle" in body["error"]


def test_patch_bundle_response_carries_bundle_field(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    _st, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"bundle": "code_review"},
    )
    assert "bundle" in body, f"PATCH response missing bundle field: {body}"
    assert body["bundle"] == "code_review"


def test_workspace_still_deferred(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _request(
        base + f"/api/session/{sid}",
        "PATCH",
        {"workspace": scratch_ws("other")},
    )
    assert status == 400, body
    assert "workspace" in body["error"]
