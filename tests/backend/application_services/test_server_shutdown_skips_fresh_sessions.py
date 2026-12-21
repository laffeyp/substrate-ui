# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a shutdown counts a session that never had a turn apart from failures, marks it
ended, and leaves it so at the next start."""

from __future__ import annotations

import functools
import itertools

from support.serving import serving

from pathlib import Path

import pytest
from topologies.session.session_management.sessions import Sessions  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402
import json
from urllib.request import Request
from urllib.request import urlopen


@pytest.fixture
def registry(app: server.App) -> Sessions:
    return app.sessions


SESSION_NUMBERS = itertools.count(1)


def _create_fresh(registry: Sessions, tmp_path: Path, name: str) -> str:
    sid = f"s_shut_{next(SESSION_NUMBERS):03d}"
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

    outcome = app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert vars(outcome) == {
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
    app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert registry.catalog.get(sid).status == "ended"

    fresh = make_registry(
        base=app.sessions.base,
        session_topology_factory=functools.partial(topology_from_manifest, app.sessions.opening),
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
    with serving(app) as base:
        _create_fresh(registry, tmp_path, "fresh")

        parked = _create_fresh(registry, tmp_path, "parked")
        req = Request(
            base + f"/api/session/{parked}/turn",
            data=json.dumps({"text": "priming"}).encode(),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urlopen(req, timeout=30):
            pass

        ended = _create_fresh(registry, tmp_path, "ended")
        registry.catalog.update(ended, status="ended")

        outcome = app.program_stop.end_all_runs(per_session_timeout=15.0)
    assert vars(outcome) == {
        "ended": 1,
        "skipped_fresh": 1,
        "skipped_ended": 1,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }
