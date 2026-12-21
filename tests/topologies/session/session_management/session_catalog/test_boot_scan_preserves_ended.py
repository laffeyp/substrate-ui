# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session marked ended stays ended after a new start, whether its record is missing
or torn."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

import server  # noqa: E402
from substrate import RecordGapError
from topologies.session.session_management.session_catalog import record_status


def _write_ended_manifest(session_dir: Path) -> None:
    session_dir.mkdir(parents=True)
    manifest = {
        "session_id": session_dir.name,
        "name": "flipped-to-ended",
        "created_at": time.time(),
        "driver": "deterministic",
        "workspace": str(session_dir / "workspace"),
        "workspace_shape": "flat",
        "record_root": str(session_dir / "record"),
        "status": "ended",
        "bundle": None,
        "seed": "",
        "tools": None,
        "role": "default",
        "per_turn": "",
    }
    (session_dir / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


def test_boot_scan_preserves_ended_when_no_record_dir_exists(tmp_path: Path) -> None:
    sid = "s_test_abc"
    _write_ended_manifest(tmp_path / sid)

    reg = server.App(tmp_path).sessions
    reg.catalog.boot_scan()
    manifest = reg.catalog.get(sid)
    assert manifest is not None
    assert manifest.status == "ended", (
        f"boot_scan re-derived a terminal status; got {manifest.status!r}. "
        "The `"
        f"if manifest.status == 'ended': true_status = 'ended'"
        "` guard in session_registry.py has drifted."
    )


def test_boot_scan_preserves_ended_when_record_dir_is_torn(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = "s_test_torn"
    _write_ended_manifest(tmp_path / sid)
    (tmp_path / sid / "record").mkdir()

    def _raise_read(*_a, **_kw):
        raise RecordGapError("simulated torn tail (test)")

    monkeypatch.setattr(record_status, "read_record", _raise_read)

    reg = server.App(tmp_path).sessions
    reg.catalog.boot_scan()
    manifest = reg.catalog.get(sid)
    assert manifest is not None
    assert manifest.status == "ended"
