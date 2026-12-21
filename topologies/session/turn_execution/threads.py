# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The worker thread of a turn: a coroutine of a `Runtime` on its own loop, and the stop of runs in
flight: their live producers cancelled, then their tasks, each against one deadline for all."""

from __future__ import annotations

import asyncio
import threading
import time
from collections.abc import Callable, Coroutine, Sequence
from concurrent.futures import Future
from dataclasses import dataclass
from functools import partial
from pathlib import Path
from typing import Any

from substrate import Runtime
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.turn_execution.runtime_setup import create_runtime
from topologies.session.turn_execution.handles import TurnHandle

_STOP_GRACE_S = 10.0
_ASK_AGAIN_S = 0.01
QUIT_CAUSE = "external"
QUIT_CALLER = "daemon:quit"


@dataclass(frozen=True)
class RunInFlight:
    loop: asyncio.AbstractEventLoop | None
    task: asyncio.Task[Any] | None
    runtime: Runtime | None
    done: threading.Event


def wait_all_set(events: Sequence[threading.Event], seconds: float) -> bool:
    end = time.monotonic() + seconds
    return all(event.wait(max(0.0, end - time.monotonic())) for event in events)


def _ask(loop: asyncio.AbstractEventLoop, callback: Callable[[], object]) -> bool:
    try:
        loop.call_soon_threadsafe(callback)
    except RuntimeError:
        return False
    return True


def once_the_turn_has_begun(runtime: Runtime, stop: Callable[[], None]) -> None:
    if set(runtime.live_instances().values()) == {SessionProducerKind.SESSION_INPUT}:
        asyncio.get_running_loop().call_soon(once_the_turn_has_begun, runtime, stop)
    else:
        stop()


def _cancel_live(runtime: Runtime | None, cause: str, caller: str) -> Callable[[], None]:
    if runtime is None:
        return lambda: None

    def cancel() -> None:
        for instance in list(runtime.live_instances()):
            runtime.cancel_producer(instance, cause=cause, caller=caller)

    return partial(once_the_turn_has_begun, runtime, cancel)


def _ask_every(
    runs: Callable[[], Sequence[RunInFlight]],
    deadline: float,
    ask: Callable[[RunInFlight, asyncio.AbstractEventLoop], bool],
) -> list[RunInFlight]:
    asked: dict[int, RunInFlight] = {}
    while True:
        current = runs()
        for run in current:
            if id(run.done) not in asked and run.loop is not None and ask(run, run.loop):
                asked[id(run.done)] = run
        if all(id(run.done) in asked for run in current) or time.monotonic() >= deadline:
            return list(asked.values())
        time.sleep(_ASK_AGAIN_S)


def stop_in_flight(
    runs: Callable[[], Sequence[RunInFlight]], *, cause: str, caller: str, grace_seconds: float
) -> None:
    producers_deadline = time.monotonic() + grace_seconds
    asked = _ask_every(
        runs,
        producers_deadline,
        lambda run, loop: _ask(loop, _cancel_live(run.runtime, cause, caller)),
    )
    if wait_all_set([run.done for run in asked], producers_deadline - time.monotonic()):
        return
    tasks_deadline = time.monotonic() + grace_seconds
    cancelled = _ask_every(
        runs,
        tasks_deadline,
        lambda run, loop: run.task is not None and _ask(loop, run.task.cancel),
    )
    wait_all_set([run.done for run in cancelled], tasks_deadline - time.monotonic())


def _stop_late_turn(handle: TurnHandle, done: threading.Event) -> None:
    def still_running() -> list[RunInFlight]:
        if done.is_set():
            return []
        return [RunInFlight(handle.loop, handle.task, handle.runtime, done)]

    stop_in_flight(
        still_running,
        cause="timeout",
        caller="turn_sync:timeout",
        grace_seconds=_STOP_GRACE_S,
    )


def run_on_worker[T](
    start: Callable[[Runtime], Coroutine[Any, Any, T]],
    record_root: Path,
    *,
    verb: str,
    timeout_seconds: float | None,
    handle_out: TurnHandle,
    on_pending_interrupt: Callable[[str, Runtime, asyncio.AbstractEventLoop, str], object],
) -> T:
    outcome: Future[T] = Future()
    ready = threading.Event()
    done = threading.Event()

    def worker() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            runtime = create_runtime(record_root)
            task = loop.create_task(start(runtime))
            handle_out.loop = loop
            handle_out.task = task
            handle_out.runtime = runtime
            if handle_out.pending is not None:
                session_id, tier = handle_out.pending
                on_pending_interrupt(session_id, runtime, loop, tier)
            ready.set()
            outcome.set_result(loop.run_until_complete(task))
        except asyncio.CancelledError:
            outcome.cancel()
        except Exception as exc:  # noqa: BLE001 — carried to the caller, who raises it
            outcome.set_exception(exc)
        finally:
            loop.close()
            done.set()

    threading.Thread(target=worker, daemon=True).start()
    if not done.wait(timeout_seconds):
        ready.wait(1.0)
        _stop_late_turn(handle_out, done)
        raise TimeoutError(
            f"TurnDispatcher.turn_sync: {verb} against {record_root} exceeded "
            f"{timeout_seconds}s and was cancelled"
        )
    if outcome.cancelled():
        raise TimeoutError(f"{verb} against {record_root} was cancelled")
    return outcome.result(timeout=0)
