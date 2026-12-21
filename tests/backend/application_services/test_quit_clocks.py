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
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.session_management.sessions import Sessions
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.configuration import SessionConfig
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from substrate import Topology

MAIN_TS = Path(__file__).resolve().parents[3] / "src" / "main" / "backend_process.ts"


def test_the_server_ends_itself_before_electron_kills_it() -> None:
    match = re.search(r"const KILL_GRACE_MS = ([\d_]+);", MAIN_TS.read_text(encoding="utf-8"))
    assert match is not None
    kill_grace_s = int(match.group(1).replace("_", "")) / 1000
    assert stopping.SHUTDOWN_SWEEP_DEADLINE_S < process.SHUTDOWN_HARD_DEADLINE_S < kill_grace_s


def _session(reg: Sessions, sid: str, tmp_path: Path) -> None:
    reg.catalog.create(
        session_id=sid,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / f"ws_{sid}"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    reg.dispatcher.turn_sync(
        sid,
        UserMessage(text="hello", turn_index=0, assembled_prompt="hello", slash_source="user"),
    )


@pytest.mark.timeout(20)
def test_a_session_whose_lock_is_held_does_not_hold_the_sweep(
    app: server.App, tmp_path: Path
) -> None:
    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=SessionConfig(
                driver=DeterministicResponder(seed=0),
                driver_name="deterministic",
                driver_context_tokens=4096,
                seed="",
                tools={},
                per_turn="",
                max_turns=200,
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                script=None,
                first_turn_user_message=first,
            )
        )

    reg = app.sessions
    reg.dispatcher._session_topology_factory = factory
    stuck, free = "s_00000000000000a5", "s_00000000000000a6"
    _session(reg, stuck, tmp_path)
    _session(reg, free, tmp_path)
    lock = reg.turn_queue.lock_for(stuck)
    lock.acquire()
    try:
        t0 = time.monotonic()
        outcome = app.program_stop.end_all_runs(per_session_timeout=1.0, deadline_s=10.0)
        elapsed = time.monotonic() - t0
    finally:
        lock.release()
    assert outcome.busy == 1 and outcome.ended == 1
    assert elapsed < 8.0
    manifest = reg.catalog.get(free)
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_the_sweep_defers_what_it_cannot_reach_by_its_deadline(
    app: server.App, tmp_path: Path
) -> None:
    reg = app.sessions
    reg.dispatcher._session_topology_factory = lambda *_a: None
    for sid in ("s_00000000000000b5", "s_00000000000000b6"):
        reg.catalog.create(
            session_id=sid,
            name=None,
            driver="deterministic",
            workspace=str(tmp_path / f"ws_{sid}"),
            workspace_shape="flat",
            bundle=None,
            seed="",
            make_repository=False,
        )
    outcome = app.program_stop.end_all_runs(per_session_timeout=1.0, deadline_s=0.0)
    assert outcome.deferred == 2 and outcome.ended == 0
