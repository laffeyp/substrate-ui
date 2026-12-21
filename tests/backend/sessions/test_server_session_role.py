# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session is created with its role and keeps it in its manifest."""

from __future__ import annotations

import functools

import json
from pathlib import Path

from support.serving import call  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=10)
    return status, payload


def test_default_role_when_absent(app: server.App, base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(url + "/api/session", {"driver": "deterministic"})
    assert status == 200, body
    assert body["role"] == "default"
    sid = body["session_id"]
    manifest = app.sessions.catalog.get(sid)
    assert manifest.role == "default"


def test_custom_role_that_resolves(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "role": "default"},
    )
    assert status == 200, body
    assert body["role"] == "default"


def test_unknown_role_returns_400(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "role": "does-not-exist-xyz"},
    )
    assert status == 400, body
    combined = json.dumps(body)
    assert "does-not-exist-xyz" in combined


def test_role_survives_boot_scan(app: server.App, base_and_store: tuple[str, Path]) -> None:
    url, base_path = base_and_store
    status, body = _post(url + "/api/session", {"driver": "deterministic", "role": "default"})
    assert status == 200
    sid = body["session_id"]

    fresh = make_registry(
        base=base_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.sessions.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(sid)
    assert reloaded is not None
    assert reloaded.role == "default"
