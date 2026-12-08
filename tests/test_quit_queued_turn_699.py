# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 699: a turn queued behind a running turn does not start once the shutdown has begun.

`BUDGET_TURNS=window npm run gate:budget` held a second message behind pane 1's running turn. The quit's
sweep interrupted that turn, which released the session's lock, and the queued POST /turn took the lock
before the sweep's end turn did (TURN_ACCEPTED 3 ms after the quit began). The sweep then waited 10 s for
a lock a new five-minute turn held, ended that session as `busy`, and the process did not exit until the
40 s hard deadline. The builder `turn_sync` runs under the lock now refuses once `shutdown_started` is set.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

import pytest
import server
from daemon.sessions import lifecycle
from substrate_boundary import (
    DeterministicResponder,
    SessionManifest,
    SessionRegistry,
    SessionStatus,
)
from substrate_boundary import UserMessage, session_topology


def _registry(tmp_path: Path) -> SessionRegistry:
    def factory(m: SessionManifest, first: Any = None) -> Any:
        return session_topology(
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

    return SessionRegistry(base=tmp_path / "sessions", session_topology_factory=factory)


@pytest.mark.timeout(30)
def test_a_queued_turn_taking_the_lock_after_the_shutdown_began_does_not_start(
    app: server.App, tmp_path: Path
) -> None:
    reg = _registry(tmp_path)
    app.registry = reg
    sid = "s_00000000000000c7"
    reg.create(
        session_id=sid,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    reg.turn_sync(
        sid, UserMessage(text="hello", turn_index=0, assembled_prompt="hello", slash_source="user")
    )
    lock = reg._turn_threading_locks.setdefault(sid, threading.Lock())
    lock.acquire()  # the running turn
    built: list[int] = []
    raised: list[BaseException] = []

    def queued_post() -> None:
        def build(_manifest: Any, _root: Path) -> Any:
            lifecycle._refuse_turn_while_stopping(app)
            built.append(1)  # the handler's TURN_ACCEPTED is emitted here
            return UserMessage(
                text="and then this", turn_index=1, assembled_prompt="", slash_source="daemon"
            )

        try:
            reg.turn_sync(sid, resume_event_builder=build)
        except BaseException as exc:  # noqa: BLE001 - the test reads what the queued POST got
            raised.append(exc)

    waiting = threading.Thread(target=queued_post)
    waiting.start()
    app.shutdown_started.set()  # `_claim_shutdown` sets it before the sweep's first interrupt
    lock.release()  # the sweep's interrupt parked the running turn
    waiting.join(timeout=10)
    assert not waiting.is_alive()
    assert built == []
    assert len(raised) == 1 and isinstance(raised[0], lifecycle._DaemonStopping)
    outcome = lifecycle._shutdown_all_sessions(app, per_session_timeout=2.0, deadline_s=10.0)
    assert outcome["busy"] == 0 and outcome["ended"] == 1
    manifest = reg.get(sid)
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_a_turn_before_the_shutdown_is_not_refused(app: server.App) -> None:
    lifecycle._refuse_turn_while_stopping(app)  # no raise while the daemon runs
