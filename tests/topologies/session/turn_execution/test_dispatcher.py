# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""TurnDispatcher runs a turn on a session over the catalog, the end callbacks, the running turns
and the queue it is given."""

from __future__ import annotations

import threading
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.queue import TurnQueue
from topologies.session.events import UserMessage
from support.registry_build import make_registry

SESSION_ID = "s_00000000000000f2"


def message(text: str) -> UserMessage:
    return UserMessage(text=text, turn_index=0, assembled_prompt=text, slash_source="user")


def build(
    tmp_path: Path, factory: object = lambda *_arguments: None
) -> tuple[SessionCatalog, TurnQueue, TurnDispatcher]:
    base = tmp_path / "sessions"
    base.mkdir()
    catalog = SessionCatalog(base, NameIndex(base), lambda manifest: None)
    queue = TurnQueue(4, lambda session_id: None)
    dispatcher = TurnDispatcher(
        catalog=catalog,
        end_callbacks=EndCallbacks(),
        running_turns=RunningTurns(),
        turn_queue=queue,
        session_topology_factory=factory,  # type: ignore[arg-type]
        on_pending_interrupt=lambda *_arguments: None,
    )
    catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    return catalog, queue, dispatcher


def test_a_registry_without_a_topology_factory_refuses_a_turn(tmp_path: Path) -> None:
    registry = make_registry(base=tmp_path / "sessions")
    with pytest.raises(RuntimeError, match="no session_topology_factory was injected"):
        registry.dispatcher.turn_sync(SESSION_ID, message("hello"))


def test_an_unknown_session_is_a_key_error_before_any_lock(tmp_path: Path) -> None:
    _catalog, queue, dispatcher = build(tmp_path)
    with pytest.raises(KeyError, match="unknown session_id"):
        dispatcher.turn_sync("s_missing", message("hello"))
    assert not queue.lock_for("s_missing").locked()


def test_a_session_that_vanishes_while_its_turn_waits_for_the_lock_ends_the_turn(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    catalog, queue, dispatcher = build(tmp_path)
    lock = queue.lock_for(SESSION_ID)
    lock.acquire()
    first_look = threading.Event()
    get = catalog.get

    def get_and_signal(session_id: str) -> object:
        found = get(session_id)
        first_look.set()
        return found

    monkeypatch.setattr(catalog, "get", get_and_signal)
    raised: list[BaseException] = []

    def waiting_turn() -> None:
        try:
            dispatcher.turn_sync(SESSION_ID, message("hello"))
        except BaseException as exc:  # noqa: BLE001 — a thread: the test asserts on it
            raised.append(exc)

    thread = threading.Thread(target=waiting_turn)
    thread.start()
    assert first_look.wait(10)
    catalog.remove(SESSION_ID)
    lock.release()
    thread.join(30)

    assert len(raised) == 1 and isinstance(raised[0], SessionEndedMidTurnError)
    assert str(raised[0]) == f"session {SESSION_ID!r} vanished before the turn started"
    assert not lock.locked()


def test_a_turn_with_neither_event_nor_builder_is_refused_and_frees_the_lock(
    tmp_path: Path,
) -> None:
    _catalog, queue, dispatcher = build(tmp_path)
    with pytest.raises(ValueError, match="pass either resume_event or resume_event_builder"):
        dispatcher.turn_sync(SESSION_ID)
    assert not queue.lock_for(SESSION_ID).locked()
