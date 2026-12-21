# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""run_on_worker runs a coroutine of a Runtime on its own loop in a worker thread; runs in flight
are stopped together."""

from __future__ import annotations

import asyncio
import threading
import time
from collections.abc import Callable, Coroutine
from pathlib import Path
from typing import Any

import pytest

from substrate import Runtime
from topologies.session.turn_execution import threads
from topologies.session.turn_execution.handles import TurnHandle


def run[Result](
    tmp_path: Path,
    work: Callable[[], Coroutine[Any, Any, Result]],
    handle: TurnHandle | None = None,
    timeout_seconds: float | None = 10.0,
    on_pending_interrupt: Callable[..., object] = lambda *_arguments: None,
) -> Result:
    return threads.run_on_worker(
        lambda _runtime: work(),
        tmp_path / "record",
        verb="resume",
        timeout_seconds=timeout_seconds,
        handle_out=handle or TurnHandle(),
        on_pending_interrupt=on_pending_interrupt,
    )


def test_the_result_of_the_coroutine_comes_back_from_another_thread(tmp_path: Path) -> None:
    caller = threading.get_ident()
    ran_on: list[int] = []

    async def work() -> str:
        ran_on.append(threading.get_ident())
        return "done"

    assert run(tmp_path, work) == "done"
    assert ran_on and ran_on[0] != caller


def test_the_handle_holds_the_loop_task_and_runtime_of_the_turn(tmp_path: Path) -> None:
    handle = TurnHandle()

    async def work() -> None:
        return None

    run(tmp_path, work, handle)
    assert isinstance(handle.runtime, Runtime)
    assert handle.loop is not None and handle.task is not None


def test_an_exception_of_the_coroutine_reaches_the_caller(tmp_path: Path) -> None:
    async def work() -> None:
        raise ValueError("the model step broke")

    with pytest.raises(ValueError, match="the model step broke"):
        run(tmp_path, work)


def test_a_cancelled_coroutine_is_a_timeout_error_naming_the_verb(tmp_path: Path) -> None:
    async def work() -> None:
        raise asyncio.CancelledError()

    with pytest.raises(TimeoutError) as raised:
        run(tmp_path, work)
    assert str(raised.value) == f"resume against {tmp_path / 'record'} was cancelled"


def test_a_turn_past_its_timeout_is_stopped_and_named(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(threads, "_STOP_GRACE_S", 0.2)

    async def work() -> None:
        await asyncio.sleep(30)

    with pytest.raises(TimeoutError) as raised:
        run(tmp_path, work, timeout_seconds=0.3)
    assert str(raised.value) == (
        f"TurnDispatcher.turn_sync: resume against {tmp_path / 'record'} "
        f"exceeded 0.3s and was cancelled"
    )


def test_an_interrupt_kept_before_the_loop_existed_is_handed_to_the_caller(tmp_path: Path) -> None:
    handle = TurnHandle()
    handle.pending = ("s_one", "hard")
    handed: list[tuple[Any, ...]] = []

    async def work() -> None:
        return None

    run(tmp_path, work, handle, on_pending_interrupt=lambda *arguments: handed.append(arguments))
    assert len(handed) == 1
    session_id, runtime, loop, tier = handed[0]
    assert (session_id, tier) == ("s_one", "hard")
    assert runtime is handle.runtime and loop is handle.loop


def test_no_interrupt_is_handed_over_when_none_was_kept(tmp_path: Path) -> None:
    handed: list[object] = []

    async def work() -> None:
        return None

    run(tmp_path, work, on_pending_interrupt=lambda *arguments: handed.append(arguments))
    assert handed == []


def start_sleeping_run() -> threads.RunInFlight:
    ready = threading.Event()
    done = threading.Event()
    box: dict[str, Any] = {}

    def worker() -> None:
        loop = asyncio.new_event_loop()
        task = loop.create_task(asyncio.sleep(30))
        box["loop"], box["task"] = loop, task
        ready.set()
        try:
            loop.run_until_complete(task)
        except asyncio.CancelledError:
            pass
        finally:
            loop.close()
            done.set()

    threading.Thread(target=worker, daemon=True).start()
    ready.wait(5)
    return threads.RunInFlight(box["loop"], box["task"], None, done)


def test_waiting_for_many_events_shares_one_deadline() -> None:
    events = [threading.Event() for _ in range(5)]
    started = time.monotonic()
    assert not threads.wait_all_set(events, 0.3)
    assert time.monotonic() - started < 0.6
    for event in events:
        event.set()
    assert threads.wait_all_set(events, 0.3)


def test_runs_in_flight_are_cancelled_together_against_one_grace() -> None:
    runs = [start_sleeping_run() for _ in range(5)]
    started = time.monotonic()
    threads.stop_in_flight(lambda: runs, cause="external", caller="test", grace_seconds=0.3)
    assert all(run.done.is_set() for run in runs)
    assert time.monotonic() - started < 1.0
