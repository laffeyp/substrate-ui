# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a turn can wait for its session's lock a bounded time, and then says that the session
is busy."""

from __future__ import annotations

import time
from pathlib import Path

import pytest

from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.session_management.sessions import Sessions
from topologies.session.turn_execution.exceptions import SessionBusyError
from support.registry_build import build_registry, run_turn

SID = "s_00000000000000e3"


def _registry(tmp_path: Path) -> Sessions:
    reg = build_registry(tmp_path, DeterministicResponder(seed=0), driver_context_tokens=100_000)
    reg.catalog.create(
        session_id=SID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="SEED",
        make_repository=False,
    )
    return reg


@pytest.mark.timeout(10)
def test_a_held_lock_ends_the_wait_with_session_busy(tmp_path: Path) -> None:
    reg = _registry(tmp_path)
    lock = reg.turn_queue.lock_for(SID)
    lock.acquire()
    try:
        t0 = time.monotonic()
        with pytest.raises(SessionBusyError):
            run_turn(reg, SID, "hello", lock_timeout_seconds=0.5)
        assert 0.4 <= time.monotonic() - t0 < 3.0
    finally:
        lock.release()


def test_a_free_lock_runs_the_turn_and_is_released(tmp_path: Path) -> None:
    reg = _registry(tmp_path)
    run_turn(reg, SID, "hello", lock_timeout_seconds=0.5)
    run_turn(reg, SID, "hello", lock_timeout_seconds=0.5)
    assert reg.turn_queue.next_turn_index(SID) == 2
    assert not reg.turn_queue.lock_for(SID).locked()
