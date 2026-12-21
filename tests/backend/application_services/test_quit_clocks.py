# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the limits of a quit come in order, the sweep's, the server's and the app's, and that
a session whose turn is stuck does not hold the sweep."""

from __future__ import annotations

import re
import time
from pathlib import Path

import pytest
import server

from backend import process
from backend.application_services import shutdown as stopping
from topologies.session.events import UserMessage
from topologies.session.session_management.session_catalog.manifest import SessionStatus

MAIN_TS = Path(__file__).resolve().parents[3] / "src" / "main" / "backend_process.ts"


def test_the_server_ends_itself_before_electron_kills_it() -> None:
    match = re.search(r"const KILL_GRACE_MS = ([\d_]+);", MAIN_TS.read_text(encoding="utf-8"))
    assert match is not None
    kill_grace_s = int(match.group(1).replace("_", "")) / 1000
    assert stopping.SHUTDOWN_SWEEP_DEADLINE_S < process.SHUTDOWN_HARD_DEADLINE_S < kill_grace_s


def _create_session(app: server.App, session_id: str, tmp_path: Path) -> None:
    app.sessions.catalog.create(
        session_id=session_id,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / f"ws_{session_id}"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )


def _run_a_turn(app: server.App, session_id: str) -> None:
    message = UserMessage(text="hello", turn_index=0, assembled_prompt="hello", slash_source="user")
    app.sessions.dispatcher.turn_sync(session_id, message)


@pytest.mark.timeout(20)
def test_a_session_whose_lock_is_held_does_not_hold_the_sweep(
    app: server.App, tmp_path: Path
) -> None:
    stuck, free = "s_00000000000000a5", "s_00000000000000a6"
    for session_id in (stuck, free):
        _create_session(app, session_id, tmp_path)
        _run_a_turn(app, session_id)

    with app.sessions.turn_queue.lock_for(stuck):
        started = time.monotonic()
        outcome = app.program_stop.end_all_runs(per_session_timeout=1.0, deadline_s=10.0)
        elapsed = time.monotonic() - started

    assert outcome.busy == 1 and outcome.ended == 1
    assert elapsed < 8.0
    manifest = app.sessions.catalog.get(free)
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_the_sweep_defers_what_it_cannot_reach_by_its_deadline(
    app: server.App, tmp_path: Path
) -> None:
    for session_id in ("s_00000000000000b5", "s_00000000000000b6"):
        _create_session(app, session_id, tmp_path)

    outcome = app.program_stop.end_all_runs(per_session_timeout=1.0, deadline_s=0.0)

    assert outcome.deferred == 2 and outcome.ended == 0
