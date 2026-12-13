# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The worker thread of a turn: a coroutine of a `Runtime` on its own loop, and the stop of a turn
that timed out."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable, Coroutine
from pathlib import Path
from typing import Any

from substrate import Runtime
from orchestration.predicate_budget import SESSION_PREDICATE_BUDGET_US
from orchestration.turns.handles import TurnHandle

_STOP_GRACE_S = 10.0


def _stop_timed_out_turn(handle: TurnHandle | None, done: threading.Event) -> None:
    if handle is None or handle.loop is None:
        return
    loop, task, runtime = handle.loop, handle.task, handle.runtime

    def _cancel_live() -> None:
        if runtime is None:
            return
        for instance in list(runtime.live_instances()):
            runtime.cancel_producer(instance, cause="timeout", caller="turn_sync:timeout")

    try:
        loop.call_soon_threadsafe(_cancel_live)
    except RuntimeError:
        return
    if done.wait(_STOP_GRACE_S):
        return
    if task is not None:
        try:
            loop.call_soon_threadsafe(task.cancel)
        except RuntimeError:
            return
        done.wait(_STOP_GRACE_S)


def run_on_worker(
    start: Callable[[Runtime], Coroutine[Any, Any, Any]],
    record_root: Path,
    *,
    verb: str,
    timeout_seconds: float | None,
    handle_out: TurnHandle,
    on_pending_interrupt: Callable[[str, Runtime, asyncio.AbstractEventLoop, str], object],
) -> Any:
    box: dict[str, Any] = {}
    ready = threading.Event()
    done = threading.Event()

    def worker() -> None:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            runtime = Runtime(record_root, persistent=True, budget_us=SESSION_PREDICATE_BUDGET_US)
            task = loop.create_task(start(runtime))
            handle_out.loop = loop
            handle_out.task = task
            handle_out.runtime = runtime
            if handle_out.pending is not None:
                pending_session_id, pending_tier = handle_out.pending
                on_pending_interrupt(pending_session_id, runtime, loop, pending_tier)
            ready.set()
            box["result"] = loop.run_until_complete(task)
        except asyncio.CancelledError:
            box["cancelled"] = True
        except Exception as exc:  # noqa: BLE001
            box["error"] = exc
        finally:
            loop.close()
            done.set()

    threading.Thread(target=worker, daemon=True).start()
    if not done.wait(timeout_seconds):
        ready.wait(1.0)
        _stop_timed_out_turn(handle_out, done)
        raise TimeoutError(
            f"TurnDispatcher.turn_sync: {verb} against {record_root} exceeded "
            f"{timeout_seconds}s and was cancelled"
        )
    if box.get("cancelled"):
        raise TimeoutError(f"{verb} against {record_root} was cancelled")
    if "error" in box:
        raise box["error"]
    return box["result"]
