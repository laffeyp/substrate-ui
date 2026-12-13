# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 217a invariant — `shutdown_all_sessions` buckets fresh sessions
under `skipped_fresh` and transitions their manifest to `"ended"` without
opening the record.

A fresh session (a manifest with no record dir on disk) cannot receive a
`SessionEndRequested` — `turn_sync` raises `FreshSessionRequiresUserMessage`
because the `session_open` producer can only open a run from a `UserMessage`.
The SIGTERM sweep catches that error, flips the manifest to `"ended"` at the
daemon layer (rule 12: no record to preserve — nothing existed), and buckets
the outcome under `skipped_fresh`.

This test locks the two behaviors that piece-B commit 391c680 relied on but
never covered:
  1. A fresh session under shutdown buckets as `skipped_fresh` (not `failed`).
  2. The manifest transitions to `"ended"` and survives a boot_scan.

Regressions this catches:
  - `FreshSessionRequiresUserMessage` renamed → bucket flips to `failed`
    (server.py's isinstance check in `shutdown_all_sessions` would still work, but the sweep test
    now names the outcome explicitly).
  - The catch branch drops the `update_status(..., "ended")` call →
    a fresh session survives shutdown as `"provisioned"` and re-enters
    the sweep on next boot.
"""

from __future__ import annotations

import functools

from _serving import serving

from pathlib import Path

import pytest
from orchestration.sessions import Sessions  # noqa: E402

import server  # noqa: E402
from orchestration.opening.from_manifest import topology_from_manifest  # noqa: E402
from daemon.sessions import lifecycle  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


@pytest.fixture
def registry(app: server.App, tmp_path: Path) -> Sessions:
    reg = make_registry(
        base=tmp_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.opening),
    )
    app.sessions = reg
    return reg


_COUNTER = 0


def _create_fresh(registry: Sessions, tmp_path: Path, name: str) -> str:
    global _COUNTER
    _COUNTER += 1
    sid = f"s_shut_{_COUNTER:03d}"
    m = registry.catalog.create(
        session_id=sid,
        name=name,
        driver="deterministic",
        workspace=str(tmp_path / name),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    return m.session_id


def test_shutdown_buckets_fresh_session_as_skipped_fresh(
    app: server.App, registry: Sessions, tmp_path: Path
) -> None:
    sid = _create_fresh(registry, tmp_path, "never-opened")
    manifest = registry.catalog.get(sid)
    assert manifest is not None
    assert not Path(manifest.record_root).exists(), (
        "fresh session must have no record dir before the sweep"
    )

    outcome = lifecycle.shutdown_all_sessions(app, per_session_timeout=10.0)
    assert outcome == {
        "ended": 0,
        "skipped_fresh": 1,
        "skipped_ended": 0,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }


def test_fresh_session_transitions_to_ended_and_survives_reboot(
    app: server.App, registry: Sessions, tmp_path: Path
) -> None:
    sid = _create_fresh(registry, tmp_path, "fresh-then-ended")
    lifecycle.shutdown_all_sessions(app, per_session_timeout=10.0)
    assert registry.catalog.get(sid).status == "ended"

    fresh = make_registry(
        base=tmp_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(sid)
    assert reloaded is not None
    assert reloaded.status == "ended", (
        f"boot_scan lost the ended-status transition; got {reloaded.status!r}"
    )


def test_shutdown_mixes_fresh_parked_and_ended_buckets(
    app: server.App, registry: Sessions, tmp_path: Path
) -> None:
    import json as _json
    from urllib.request import Request, urlopen

    with serving(app) as base:
        _create_fresh(registry, tmp_path, "fresh")

        parked = _create_fresh(registry, tmp_path, "parked")
        req = Request(
            base + f"/api/session/{parked}/turn",
            data=_json.dumps({"text": "priming"}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(req, timeout=30):
            pass

        ended = _create_fresh(registry, tmp_path, "ended")
        registry.catalog.update(ended, status="ended")

        outcome = lifecycle.shutdown_all_sessions(app, per_session_timeout=15.0)
    assert outcome == {
        "ended": 1,
        "skipped_fresh": 1,
        "skipped_ended": 1,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }
