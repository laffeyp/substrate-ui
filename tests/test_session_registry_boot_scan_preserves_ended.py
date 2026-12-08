# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 224f — direct test that `boot_scan` preserves `"ended"` as terminal.

The 217a shutdown path flips a fresh session's manifest to `"ended"` at
the daemon layer without opening a record. `_scan_record_status` returns
`"parked"` for a missing record dir and `"interrupted"` for a torn one —
both would overwrite the terminal `"ended"` state if boot_scan
re-derived unconditionally. session_registry.py `_scan`'s `if manifest.status == SessionStatus.ENDED` branch short-circuits
`"ended"` before re-derive.

Only `test_fresh_session_transitions_to_ended_and_survives_reboot`
exercises the branch end-to-end. This file isolates it: two direct tests
that write an on-disk manifest with `status="ended"` and assert the
reloaded value stays `"ended"` regardless of what the record dir looks
like. A future change that added a new clause overriding `"ended"` would
fail these before a downstream test caught the drift.
"""

from __future__ import annotations

import functools

import json
import time
from pathlib import Path

import pytest
from substrate_boundary import SessionRegistry  # noqa: E402

import server  # noqa: E402
from daemon.sessions import build  # noqa: E402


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


def test_boot_scan_preserves_ended_when_no_record_dir_exists(
    app: server.App, tmp_path: Path
) -> None:
    """A fresh session flipped to `"ended"` at shutdown never wrote a
    record dir. `_scan_record_status` returns `"parked"` for a missing
    record; boot_scan MUST NOT overwrite `"ended"` with that."""
    sid = "s_test_abc"
    _write_ended_manifest(tmp_path / sid)

    reg = SessionRegistry(
        base=tmp_path,
        session_topology_factory=functools.partial(
            build._build_session_topology_from_manifest, app
        ),
    )
    reg.boot_scan()
    manifest = reg.get(sid)
    assert manifest is not None
    assert manifest.status == "ended", (
        f"boot_scan re-derived a terminal status; got {manifest.status!r}. "
        "The `"
        f"if manifest.status == 'ended': true_status = 'ended'"
        "` guard in session_registry.py has drifted."
    )


def test_boot_scan_preserves_ended_when_record_dir_is_torn(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A session that had a record and ended, then the record went torn
    (bit rot, partial write). `_scan_record_status` returns `"interrupted"`
    on a raise; boot_scan MUST NOT overwrite `"ended"`. Terminal states
    are the operator's decision, not the record's."""
    from substrate_boundary import RecordGapError

    sid = "s_test_torn"
    _write_ended_manifest(tmp_path / sid)
    (tmp_path / sid / "record").mkdir()

    from substrate_boundary import session_registry as sreg

    def _raise_read(*_a, **_kw):
        raise RecordGapError("simulated torn tail (test)")

    monkeypatch.setattr(sreg, "read_record", _raise_read)

    reg = SessionRegistry(
        base=tmp_path,
        session_topology_factory=functools.partial(
            build._build_session_topology_from_manifest, app
        ),
    )
    reg.boot_scan()
    manifest = reg.get(sid)
    assert manifest is not None
    assert manifest.status == "ended"
