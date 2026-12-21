# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A soft or hard interrupt of a running turn: which live Producer is cancelled, the soft
`InterruptRequested`, and the pending interrupt that waits for the turn's loop."""

from __future__ import annotations

import asyncio
import concurrent.futures
from collections.abc import Callable
from typing import Any

from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.threads import once_the_turn_has_begun
from topologies.session.events import InterruptRequested

PENDING_INTERRUPT: dict[str, Any] = {"kind": "pending", "instance": "", "parent": None}


class Interrupter:
    def __init__(self, running_turns: RunningTurns) -> None:
        self._running_turns = running_turns

    def interrupt(
        self,
        session_id: str,
        *,
        tier: str = "hard",
        record_root: str | None = None,
    ) -> dict[str, Any] | None:
        if tier not in ("soft", "hard"):
            raise ValueError(f"tier must be 'soft' or 'hard', got {tier!r}")
        handle = self._running_turns.get(session_id)
        if handle is None:
            return None
        loop = handle.loop
        parent_runtime = handle.runtime
        if loop is None or parent_runtime is None:
            if record_root is None:
                handle.pending = (session_id, tier)
                if handle.loop is not None and handle.runtime is not None:
                    schedule_cancel(session_id, handle.runtime, handle.loop, tier)
                return dict(PENDING_INTERRUPT)
            return None
        if record_root is not None:
            child_handle = self._running_turns.running_handle_at(record_root)
            if child_handle is None:
                return None
            child_runtime = child_handle.runtime
            if child_runtime is None:
                return None
            runtime = child_runtime
            loop = child_runtime.loop
            if loop is None:
                return None
        else:
            runtime = parent_runtime

        fut = schedule_cancel(session_id, runtime, loop, tier, record_root)
        if fut is None:
            return None
        try:
            return fut.result(timeout=1.0)
        except concurrent.futures.TimeoutError:
            return dict(PENDING_INTERRUPT)


def _cancel_step(
    session_id: str,
    runtime: Any,
    tier: str,
    record_root: str | None,
    fut: "concurrent.futures.Future[dict[str, Any] | None]",
) -> Callable[[], None]:

    def _do_cancel() -> None:
        try:
            live_model = None
            live_tool = None
            for inst, kind in list(runtime.live_instances().items()):
                if kind == "model" and live_model is None:
                    live_model = inst
                elif kind == "tool" and live_tool is None:
                    live_tool = inst
            caller = (
                f"daemon:interrupt-{tier}@{record_root}"
                if record_root
                else f"daemon:interrupt-{tier}"
            )
            if live_model is not None:
                ref = runtime.cancel_producer(live_model, cause="external", caller=caller)
                fut.set_result(ref)
                return
            if live_tool is not None:
                if tier == "hard":
                    ref = runtime.cancel_producer(live_tool, cause="external", caller=caller)
                    fut.set_result(ref)
                    return
                runtime.inject_event(
                    InterruptRequested(
                        session_id=session_id,
                        tier="soft",
                        source=caller,
                    )
                )
                fut.set_result({"kind": "signal", "instance": "soft", "parent": None})
                return
            fut.set_result(None)
        except Exception as exc:  # noqa: BLE001 — carry to the caller thread
            fut.set_exception(exc)

    return _do_cancel


def schedule_cancel(
    session_id: str,
    runtime: Any,
    loop: asyncio.AbstractEventLoop,
    tier: str,
    record_root: str | None = None,
) -> "concurrent.futures.Future[dict[str, Any] | None] | None":
    fut: concurrent.futures.Future[dict[str, Any] | None] = concurrent.futures.Future()
    stop = _cancel_step(session_id, runtime, tier, record_root, fut)
    try:
        loop.call_soon_threadsafe(once_the_turn_has_begun, runtime, stop)
    except RuntimeError:
        return None
    return fut
