# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a quit interrupts a running turn before it ends the session."""

from __future__ import annotations

import asyncio
import threading
import time
from pathlib import Path

import server
from substrate import PRODUCER_CANCELLED, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.model_call import ModelRequest, ModelResponse
from support.registry_build import build_registry, run_turn
from support.serving import record_tail_seq, wait_model_started

from backend.application_services.shutdown import ProgramStop
from topologies.session.session_management.session_catalog.manifest import SessionStatus

SESSION_ID = "s_0123456789abcdef"


class SlowSecondReply(DeterministicResponder):
    def __init__(self) -> None:
        super().__init__(seed=0)
        self._calls = 0

    async def respond(self, request: ModelRequest) -> ModelResponse:
        self._calls += 1
        if self._calls == 2:
            await asyncio.sleep(30)
        return await super().respond(request)


def test_shutdown_interrupts_a_running_turn_then_ends_the_session(
    app: server.App, tmp_path: Path
) -> None:
    sessions = build_registry(tmp_path / "held", SlowSecondReply())
    stop = ProgramStop(
        app.language_views,
        app.background_work,
        app.one_shot_runs,
        sessions.catalog,
        sessions.ending,
    )
    manifest = sessions.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    record_root = Path(manifest.record_root)
    run_turn(sessions, SESSION_ID, "first")
    tail = record_tail_seq(record_root)
    second = threading.Thread(target=run_turn, args=(sessions, SESSION_ID, "second"), daemon=True)
    second.start()
    wait_model_started(record_root, after_seq=tail)
    assert sessions.catalog.get(SESSION_ID).status == SessionStatus.RUNNING

    started = time.monotonic()
    outcome = stop.end_all_runs(per_session_timeout=10.0)
    elapsed = time.monotonic() - started
    second.join(5)

    assert elapsed < 10, f"shutdown waited {elapsed:.1f} s behind a running turn"
    assert outcome.ended == 1, vars(outcome)
    kinds = [event["kind"] for event in read_record(record_root)]
    assert PRODUCER_CANCELLED in kinds, "the running turn was interrupted, on the record"
    assert "SessionEnded" in kinds
    assert sessions.catalog.get(SESSION_ID).status == SessionStatus.ENDED
