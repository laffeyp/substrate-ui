# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Tests that what begins a turn comes from the session's input and starts what it should, and that
a stop which comes while the turn loads keeps its message."""

from __future__ import annotations

import threading
import time
from pathlib import Path
from typing import Any

import pytest

from substrate import PRODUCER_CANCELLED, PRODUCER_STARTED, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_testing import runtime_faults
from support.registry_build import build_registry, run_turn
from topologies.session.events import FileWritten, Returned, SessionEndRequested, UserMessage
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.sessions import Sessions
from topologies.session.turn_execution import threads

SESSION_ID = "s_00000000000004e7"
LOADING_SECONDS = 1.0
STOPPED_WITH_ITS_MESSAGE = {
    "messages": ["second"],
    "cancelled": ["model"],
    "returned": ["interrupted"],
}


def _open_session(tmp_path: Path) -> tuple[Sessions, Path]:
    sessions = build_registry(tmp_path, DeterministicResponder(seed=0))
    manifest = sessions.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "workspace"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    return sessions, Path(manifest.record_root)


def _end(sessions: Sessions) -> SessionStatus:
    request = SessionEndRequested(session_id=SESSION_ID, source="test")
    ended, _record = sessions.dispatcher.turn_sync(SESSION_ID, request)
    return ended.status


def _producers_started(events: list[dict[str, Any]]) -> list[str]:
    return [
        event["payload"]["producer"]["kind"]
        for event in events
        if event["kind"] == PRODUCER_STARTED
    ]


def _what_became_of_the_turn(events: list[dict[str, Any]]) -> dict[str, list[str]]:
    payloads = [(event["kind"], event["payload"]) for event in events]
    return {
        "messages": [given["text"] for kind, given in payloads if kind == UserMessage.__name__],
        "cancelled": [
            given["producer"]["kind"] for kind, given in payloads if kind == PRODUCER_CANCELLED
        ],
        "returned": [given["reason"] for kind, given in payloads if kind == Returned.__name__],
    }


def _quit_while_it_loads(sessions: Sessions, is_over: threading.Event) -> None:
    while (handle := sessions.running_turns.get(SESSION_ID)) is None or handle.runtime is None:
        time.sleep(0.01)
    loading = threads.RunInFlight(handle.loop, handle.task, handle.runtime, is_over)
    threads.stop_in_flight(
        lambda: [loading],
        cause=threads.QUIT_CAUSE,
        caller=threads.QUIT_CALLER,
        grace_seconds=10.0,
    )


def test_a_later_message_comes_from_the_sessions_input(tmp_path: Path) -> None:
    sessions, record = _open_session(tmp_path)

    run_turn(sessions, SESSION_ID, "first")
    run_turn(sessions, SESSION_ID, "second")

    messages = [event for event in read_record(record) if event["kind"] == UserMessage.__name__]
    assert [(event["payload"]["text"], event["producer"]["kind"]) for event in messages] == [
        ("first", "first_message"),
        ("second", "session_input"),
    ]


def test_a_later_message_starts_the_model_once(tmp_path: Path) -> None:
    sessions, record = _open_session(tmp_path)
    run_turn(sessions, SESSION_ID, "first")
    before = len(list(read_record(record)))

    run_turn(sessions, SESSION_ID, "second")

    started = _producers_started(list(read_record(record))[before:])
    assert started == ["session_input", "model", "return"]


def test_ending_a_session_a_save_had_opened_again_starts_no_model(tmp_path: Path) -> None:
    sessions, record = _open_session(tmp_path)
    run_turn(sessions, SESSION_ID, "first")
    _end(sessions)
    saved = FileWritten(path="a.py", old_text=None, new_text="x = 1\n", view="editor")
    sessions.appender.append_event(SESSION_ID, saved)
    before = len(list(read_record(record)))

    status = _end(sessions)

    assert status == SessionStatus.ENDED
    started = _producers_started(list(read_record(record))[before:])
    assert started == ["session_input", "session_end"]


def test_a_turn_out_of_time_while_it_loads_keeps_its_message(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions, record = _open_session(tmp_path)
    run_turn(sessions, SESSION_ID, "first")
    before = len(list(read_record(record)))
    runtime_faults.hold_resumed_run_start(monkeypatch, LOADING_SECONDS)

    with pytest.raises(TimeoutError, match="exceeded"):
        run_turn(sessions, SESSION_ID, "second", timeout=LOADING_SECONDS / 5)

    later = list(read_record(record))[before:]
    assert _what_became_of_the_turn(later) == STOPPED_WITH_ITS_MESSAGE
    assert sessions.catalog.get(SESSION_ID).status == SessionStatus.PARKED


def test_a_quit_while_a_turn_loads_keeps_its_message(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions, record = _open_session(tmp_path)
    run_turn(sessions, SESSION_ID, "first")
    before = len(list(read_record(record)))
    runtime_faults.hold_resumed_run_start(monkeypatch, LOADING_SECONDS)
    is_over = threading.Event()
    quitting = threading.Thread(target=_quit_while_it_loads, args=(sessions, is_over), daemon=True)

    quitting.start()
    manifest, _record = run_turn(sessions, SESSION_ID, "second")
    is_over.set()
    quitting.join()

    later = list(read_record(record))[before:]
    assert _what_became_of_the_turn(later) == STOPPED_WITH_ITS_MESSAGE
    assert manifest.status == SessionStatus.PARKED
