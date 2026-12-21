# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 215d — SIGTERM graceful shutdown ends every session cleanly.

`end_all_runs()` walks the registered sessions and injects
`SessionEndRequested(session_id, source="daemon_shutdown")` per session
via `TurnDispatcher.turn_sync`. The session topology's `end-on-user-end`
trigger reads the source and yields `SessionEnded{reason: "daemon_shutdown"}`;
`RunFinalised` follows; the manifest transitions to `"ended"`. The SIGTERM
handler in `main()` calls this function then `srv.shutdown()` then
`sys.exit(0)`; this test exercises the shutdown function directly (a
subprocess SIGTERM test belongs in the piece-B integration sprint).

Behaviors under test:
  1. Two parked sessions both end with reason=daemon_shutdown and
     RunFinalised on their records.
  2. Both manifests transition to "ended"; a fresh Sessions
     boot_scan against the same base dir sees status="ended".
  3. An already-ended session is skipped (no second turn fired).
  4. A session whose turn_sync fails does not stop the loop; the other
     session still ends.

"""

from __future__ import annotations

import functools

from pathlib import Path

import pytest
from substrate import read_record  # noqa: E402
from substrate_testing.assertions import assert_event  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402
from support.serving import create_session
from support.serving import post_accepted


def _park(base_and_store: str, sid: str) -> None:
    post_accepted(base_and_store + f"/api/session/{sid}/turn", {"text": "priming"})


def test_shutdown_ends_every_parked_session_with_reason_daemon_shutdown(
    app: server.App,
    base_and_store: tuple[str, Path],
) -> None:
    url, tmp_path = base_and_store
    sid_a = create_session(url, tmp_path / "a", "alpha")
    sid_b = create_session(url, tmp_path / "b", "beta")
    _park(url, sid_a)
    _park(url, sid_b)

    outcome = app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert vars(outcome) == {
        "ended": 2,
        "skipped_fresh": 0,
        "skipped_ended": 0,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }

    for sid in (sid_a, sid_b):
        record_root = Path(app.sessions.catalog.get(sid).record_root)
        assert_event(record_root, "SessionEnded", reason="daemon_shutdown")
        envs = list(read_record(record_root))
        assert any(e["kind"] == "substrate.RunFinalised" for e in envs), (
            f"RunFinalised missing on {sid}"
        )


def test_shutdown_manifests_transition_to_ended_and_survive_reboot(
    app: server.App,
    base_and_store: tuple[str, Path],
) -> None:
    url, tmp_path = base_and_store
    sid = create_session(url, tmp_path / "wsp", "reboot-me")
    _park(url, sid)

    app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert app.sessions.catalog.get(sid).status == "ended"

    fresh = make_registry(
        base=tmp_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.sessions.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(sid)
    assert reloaded is not None
    assert reloaded.status == "ended"


def test_shutdown_skips_already_ended_sessions(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, tmp_path = base_and_store
    sid_live = create_session(url, tmp_path / "live", "live")
    sid_done = create_session(url, tmp_path / "done", "done")
    _park(url, sid_live)
    _park(url, sid_done)
    post_accepted(url + f"/api/session/{sid_done}/end", {})
    assert app.sessions.catalog.get(sid_done).status == "ended"

    outcome = app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert vars(outcome) == {
        "ended": 1,
        "skipped_fresh": 0,
        "skipped_ended": 1,
        "failed": 0,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }
    done_root = Path(app.sessions.catalog.get(sid_done).record_root)
    envs = list(read_record(done_root))
    reasons = [e["payload"]["reason"] for e in envs if e["kind"] == "SessionEnded"]
    assert reasons == ["user_end"], reasons


def test_shutdown_continues_when_one_session_fails(
    app: server.App, base_and_store: tuple[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    url, tmp_path = base_and_store
    sid_good = create_session(url, tmp_path / "good", "good")
    sid_bad = create_session(url, tmp_path / "bad", "bad")
    _park(url, sid_good)
    _park(url, sid_bad)

    real_turn_sync = app.sessions.dispatcher.turn_sync

    def _flaky_turn_sync(session_id: str, *args, **kwargs):
        if session_id == sid_bad:
            raise RuntimeError("simulated per-session failure")
        return real_turn_sync(session_id, *args, **kwargs)

    monkeypatch.setattr(app.sessions.dispatcher, "turn_sync", _flaky_turn_sync)

    outcome = app.program_stop.end_all_runs(per_session_timeout=10.0)
    assert vars(outcome) == {
        "ended": 1,
        "skipped_fresh": 0,
        "skipped_ended": 0,
        "failed": 1,
        "busy": 0,
        "deferred": 0,
        "background_stopped": 0,
    }
    good_root = Path(app.sessions.catalog.get(sid_good).record_root)
    assert_event(good_root, "SessionEnded", reason="daemon_shutdown")
