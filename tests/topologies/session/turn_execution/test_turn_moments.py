# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Moments between two threads that a turn passes through, through the registry's public methods."""

from __future__ import annotations

import asyncio
import threading
from pathlib import Path

import pytest

from substrate import read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_testing.responders import arespond_respond_to
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.sessions import Sessions
from support.registry_build import build_registry, run_turn

SESSION_ID = "s_00000000000000f1"


class _Counting(DeterministicResponder):
    respond = arespond_respond_to

    def __init__(self) -> None:
        super().__init__(seed=0)
        self.guard = threading.Lock()
        self.active = 0
        self.most_active = 0

    async def arespond(self, prompt: str) -> str:
        with self.guard:
            self.active += 1
            self.most_active = max(self.most_active, self.active)
        await asyncio.sleep(0.2)
        with self.guard:
            self.active -= 1
        return self._canned(prompt)


class _SlowOnCue(DeterministicResponder):
    respond = arespond_respond_to

    def __init__(self) -> None:
        super().__init__(seed=0)
        self.entered = threading.Event()
        self.slept = False

    async def arespond(self, prompt: str) -> str:
        if "SLOW" in prompt and not self.slept:
            self.slept = True
            self.entered.set()
            await asyncio.sleep(30)
        return self._canned(prompt)


def _registry(tmp_path: Path, responder: DeterministicResponder) -> Sessions:
    registry = build_registry(tmp_path, responder)
    registry.catalog.create(
        session_id=SESSION_ID,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    return registry


def test_two_turns_on_one_session_never_overlap_and_take_turn_indexes_in_order(
    tmp_path: Path,
) -> None:
    responder = _Counting()
    registry = _registry(tmp_path, responder)
    errors: list[BaseException] = []

    def turn(text: str) -> None:
        try:
            run_turn(registry, SESSION_ID, text, timeout=30.0)
        except BaseException as exc:  # noqa: BLE001 — a thread: the test asserts on it
            errors.append(exc)

    threads = [threading.Thread(target=turn, args=(f"message {i}",)) for i in range(3)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(60)
    assert errors == []
    assert responder.most_active == 1
    root = registry.catalog.get(SESSION_ID).record_root
    indexes = [e["payload"]["turn_index"] for e in read_record(root) if e["kind"] == "UserMessage"]
    assert indexes == [0, 1, 2]


def test_a_timed_out_turn_leaves_no_running_handle_and_a_free_lock(tmp_path: Path) -> None:
    registry = _registry(tmp_path, _SlowOnCue())
    run_turn(registry, SESSION_ID, "first", timeout=30.0)
    root = registry.catalog.get(SESSION_ID).record_root

    with pytest.raises(TimeoutError):
        run_turn(registry, SESSION_ID, "SLOW second", timeout=1.0)

    assert registry.interrupter.interrupt(SESSION_ID) is None
    assert registry.running_turns.running_handle_at(root) is None
    after, _root = run_turn(registry, SESSION_ID, "third", lock_timeout_seconds=1.0, timeout=30.0)
    assert after.status == SessionStatus.PARKED


def test_deleting_a_session_whose_turn_is_running_interrupts_it_then_removes_it(
    tmp_path: Path,
) -> None:
    responder = _SlowOnCue()
    registry = _registry(tmp_path, responder)
    run_turn(registry, SESSION_ID, "first", timeout=30.0)
    ended: list[tuple[str, str]] = []
    registry.end_callbacks.register(lambda session_id, because: ended.append((session_id, because)))
    outcome: dict[str, object] = {}

    def slow_turn() -> None:
        outcome["turn"] = run_turn(registry, SESSION_ID, "SLOW second", timeout=60.0)

    thread = threading.Thread(target=slow_turn)
    thread.start()
    assert responder.entered.wait(30)

    removed = registry.removal.delete(SESSION_ID)
    thread.join(60)

    assert removed.session_id == SESSION_ID
    assert registry.catalog.get(SESSION_ID) is None
    assert ended == [(SESSION_ID, "its session was deleted")]
    finished, _root = outcome["turn"]  # type: ignore[misc]
    assert finished.status == SessionStatus.PARKED
    with pytest.raises(KeyError):
        run_turn(registry, SESSION_ID, "after the delete")


def test_many_threads_asking_for_a_slot_are_admitted_up_to_the_cap_and_no_further(
    tmp_path: Path,
) -> None:
    registry = _registry(tmp_path, DeterministicResponder(seed=0))
    cap = registry.turn_queue.turn_queue_cap()
    answers: list[tuple[bool, int]] = []
    guard = threading.Lock()
    gate = threading.Barrier(24)

    def ask() -> None:
        gate.wait()
        answer = registry.turn_queue.try_enqueue_turn(SESSION_ID)
        with guard:
            answers.append(answer)

    threads = [threading.Thread(target=ask) for _ in range(24)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(30)

    assert sum(1 for admitted, _depth in answers if admitted) == cap
    assert all(depth == cap for admitted, depth in answers if not admitted)
    for _ in range(cap):
        registry.turn_queue.dequeue_turn(SESSION_ID)
    assert registry.turn_queue.try_enqueue_turn(SESSION_ID) == (True, 1)
    registry.turn_queue.dequeue_turn(SESSION_ID)
    registry.turn_queue.dequeue_turn(SESSION_ID)
    assert registry.turn_queue.try_enqueue_turn(SESSION_ID) == (True, 1)
