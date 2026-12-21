# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 699: a turn queued behind a running turn does not start once the shutdown has begun.

`BUDGET_TURNS=window npm run gate:budget` held a second message behind pane 1's running turn. The
quit's sweep interrupted that turn, which released the session's lock, and the queued POST /turn
took the lock before the sweep's end turn did (TURN_ACCEPTED 3 ms after the quit began). The sweep
then waited 10 s for a lock a new five-minute turn held, ended that session as `busy`, and the
process did not exit until the 40 s hard deadline. `turn_sync` now refuses under the lock once the
stop has begun, before it builds the turn's event.
"""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest
import server
from _serving import call, serving
from topologies.session.session_vocabulary.refusals import Stopping
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.sessions import Sessions
from topologies.session.events import UserMessage
from substrate import read_record
from topologies.session.topology_definition import session_topology
from topologies.session.topology_configuration import SessionConfig


def _registry(tmp_path: Path, app: server.App) -> Sessions:
    def factory(m: SessionManifest, first: Any = None) -> Any:
        return session_topology(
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

    sessions = app.install_registry(base=tmp_path / "sessions")
    sessions.dispatcher._session_topology_factory = factory
    return sessions


@pytest.mark.timeout(30)
def test_a_queued_turn_taking_the_lock_after_the_shutdown_began_does_not_start(
    app: server.App, tmp_path: Path
) -> None:
    reg = _registry(tmp_path, app)
    sid = "s_00000000000000c7"
    reg.catalog.create(
        session_id=sid,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    reg.dispatcher.turn_sync(
        sid, UserMessage(text="hello", turn_index=0, assembled_prompt="hello", slash_source="user")
    )
    lock = reg.turn_queue.lock_for(sid)
    lock.acquire()
    built: list[int] = []
    raised: list[BaseException] = []

    def queued_post() -> None:
        def build(_manifest: Any, _root: Path) -> Any:
            built.append(1)
            return UserMessage(
                text="and then this", turn_index=1, assembled_prompt="", slash_source="daemon"
            )

        try:
            reg.dispatcher.turn_sync(sid, resume_event_builder=build)
        except BaseException as exc:  # noqa: BLE001 - the test reads what the queued POST got
            raised.append(exc)

    waiting = threading.Thread(target=queued_post)
    waiting.start()
    app.program_stop.begin_stopping()
    lock.release()
    waiting.join(timeout=10)
    assert not waiting.is_alive()
    assert built == []
    assert len(raised) == 1 and isinstance(raised[0], Stopping)
    outcome = app.program_stop.end_all_runs(per_session_timeout=2.0, deadline_s=10.0)
    assert outcome["busy"] == 0 and outcome["ended"] == 1
    manifest = reg.catalog.get(sid)
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_a_turn_before_the_shutdown_is_not_refused(app: server.App) -> None:
    app.program_stop.refuse_while_stopping()


@pytest.mark.timeout(30)
def test_a_post_queued_behind_the_lock_is_refused_once_the_stop_has_begun(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    app.install_registry(tmp_path / "sessions")
    assert app.sessions is not None
    with serving(app) as base:
        _status, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        sid = made["session_id"]
        assert call("POST", f"{base}/api/session/{sid}/turn", {"text": "hello"})[0] == 200
        lock = app.sessions.turn_queue.lock_for(sid)
        lock.acquire()
        queued = threading.Event()
        real_enqueue = app.sessions.turn_queue.try_enqueue_turn

        def enqueue(session_id: str) -> tuple[bool, int]:
            queued.set()
            return real_enqueue(session_id)

        monkeypatch.setattr(app.sessions.turn_queue, "try_enqueue_turn", enqueue)
        answer: list[tuple[int, Any]] = []
        post = threading.Thread(
            target=lambda: answer.append(
                call("POST", f"{base}/api/session/{sid}/turn", {"text": "and then this"})
            )
        )
        post.start()
        assert queued.wait(10)
        time.sleep(0.3)
        assert app.program_stop.begin_stopping()
        lock.release()
        post.join(10)
    assert answer == [(503, {"error": "the daemon is shutting down"})]
    kinds = [e["kind"] for e in read_record(Path(app.sessions.catalog.get(sid).record_root))]  # type: ignore[union-attr]
    assert kinds.count("UserMessage") == 1
