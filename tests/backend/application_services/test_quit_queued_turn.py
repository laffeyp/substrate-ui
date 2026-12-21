# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a turn that waits behind a running one does not start once the quit has begun."""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest
import server
from substrate import read_record
from support.serving import call, serving

from topologies.session.events import UserMessage
from topologies.session.exceptions import StoppingError
from topologies.session.session_management.session_catalog.manifest import (
    SessionManifest,
    SessionStatus,
)

SESSION_ID = "s_00000000000000c7"


def _open_session(app: server.App, tmp_path: Path) -> None:
    app.sessions.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    message = UserMessage(text="hello", turn_index=0, assembled_prompt="hello", slash_source="user")
    app.sessions.dispatcher.turn_sync(SESSION_ID, message)


@pytest.mark.timeout(30)
def test_a_queued_turn_taking_the_lock_after_the_shutdown_began_does_not_start(
    app: server.App, tmp_path: Path
) -> None:
    _open_session(app, tmp_path)
    built: list[int] = []
    refused: list[StoppingError] = []

    def build(_manifest: SessionManifest, _record_root: Path) -> UserMessage:
        built.append(1)
        return UserMessage(
            text="and then this", turn_index=1, assembled_prompt="", slash_source="daemon"
        )

    def queued_post() -> None:
        try:
            app.sessions.dispatcher.turn_sync(SESSION_ID, resume_event_builder=build)
        except StoppingError as error:
            refused.append(error)

    waiting = threading.Thread(target=queued_post)
    with app.sessions.turn_queue.lock_for(SESSION_ID):
        waiting.start()
        app.program_stop.begin_stopping()
    waiting.join(timeout=10)

    assert not waiting.is_alive()
    assert built == []
    assert len(refused) == 1
    outcome = app.program_stop.end_all_runs(per_session_timeout=2.0, deadline_s=10.0)
    assert outcome.busy == 0 and outcome.ended == 1
    manifest = app.sessions.catalog.get(SESSION_ID)
    assert manifest is not None and manifest.status == SessionStatus.ENDED


def test_a_turn_before_the_shutdown_is_not_refused(app: server.App) -> None:
    app.program_stop.refuse_while_stopping()


@pytest.mark.timeout(30)
def test_a_post_queued_behind_the_lock_is_refused_once_the_stop_has_begun(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    turn_queue = app.sessions.turn_queue
    enqueue = turn_queue.try_enqueue_turn
    queued = threading.Event()

    def enqueue_and_say_so(session_id: str) -> tuple[bool, int]:
        queued.set()
        return enqueue(session_id)

    with serving(app) as base:
        _status, made = call("POST", base + "/api/session", {"driver": "deterministic"})
        session_id = made["session_id"]
        turn = f"{base}/api/session/{session_id}/turn"
        assert call("POST", turn, {"text": "hello"})[0] == 200
        monkeypatch.setattr(turn_queue, "try_enqueue_turn", enqueue_and_say_so)
        answer: list[tuple[int, Any]] = []
        post = threading.Thread(
            target=lambda: answer.append(call("POST", turn, {"text": "and then this"}))
        )
        with turn_queue.lock_for(session_id):
            post.start()
            assert queued.wait(10)
            time.sleep(0.3)
            assert app.program_stop.begin_stopping()
        post.join(10)

    assert answer == [(503, {"error": "the daemon is shutting down"})]
    record_root = Path(app.sessions.catalog.get(session_id).record_root)
    kinds = [event["kind"] for event in read_record(record_root)]
    assert kinds.count("UserMessage") == 1
