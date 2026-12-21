# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A soft or hard interrupt of a running turn: which live Producer is cancelled, the soft
`InterruptRequested`, and the pending interrupt that waits for the turn's loop."""

from __future__ import annotations

import asyncio
import concurrent.futures
from typing import Any

from substrate import Initial, Runtime
from topologies.session.events import InterruptRequested
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.handles import TurnHandle
from topologies.session.turn_execution.threads import once_the_turn_has_begun

ANSWER_SECONDS = 1.0
PENDING_INTERRUPT: dict[str, Any] = {"kind": "pending", "instance": "", "parent": None}
SOFT_SIGNAL: dict[str, Any] = {"kind": "signal", "instance": "soft", "parent": None}

type InterruptAnswer = dict[str, Any] | None


class Interrupter:
    def __init__(self, running_turns: RunningTurns) -> None:
        self._running_turns = running_turns

    def interrupt(
        self, session_id: str, *, tier: str = "hard", record_root: str | None = None
    ) -> InterruptAnswer:
        if tier not in ("soft", "hard"):
            raise ValueError(f"tier must be 'soft' or 'hard', got {tier!r}")
        handle = self._running_turns.get(session_id)
        if handle is None:
            return None
        if handle.loop is None or handle.runtime is None:
            return _keep(session_id, handle, tier) if record_root is None else None
        own = (handle.runtime, handle.loop)
        target = own if record_root is None else self._child_at(record_root)
        if target is None:
            return None
        answer = schedule_cancel(session_id, *target, tier, record_root)
        if answer is None:
            return None
        try:
            return answer.result(timeout=ANSWER_SECONDS)
        except concurrent.futures.TimeoutError:
            return dict(PENDING_INTERRUPT)

    def _child_at(self, record_root: str) -> tuple[Runtime, asyncio.AbstractEventLoop] | None:
        handle = self._running_turns.running_handle_at(record_root)
        if handle is None or handle.runtime is None or handle.runtime.loop is None:
            return None
        return handle.runtime, handle.runtime.loop


def _keep(session_id: str, handle: TurnHandle, tier: str) -> InterruptAnswer:
    handle.pending = (session_id, tier)
    if handle.loop is not None and handle.runtime is not None:
        schedule_cancel(session_id, handle.runtime, handle.loop, tier)
    return dict(PENDING_INTERRUPT)


def schedule_cancel(
    session_id: str,
    runtime: Runtime,
    loop: asyncio.AbstractEventLoop,
    tier: str,
    record_root: str | None = None,
) -> concurrent.futures.Future[InterruptAnswer] | None:
    answer: concurrent.futures.Future[InterruptAnswer] = concurrent.futures.Future()

    def stop() -> None:
        try:
            answer.set_result(_stop_what_is_live(session_id, runtime, tier, record_root))
        except Exception as exc:  # noqa: BLE001 — carried to the thread that asked
            answer.set_exception(exc)

    try:
        loop.call_soon_threadsafe(once_the_turn_has_begun, runtime, stop)
    except RuntimeError:
        return None
    return answer


def _stop_what_is_live(
    session_id: str, runtime: Runtime, tier: str, record_root: str | None
) -> InterruptAnswer:
    at_the_child = f"@{record_root}" if record_root else ""
    caller = f"daemon:interrupt-{tier}{at_the_child}"
    model = _first_live(runtime, SessionProducerKind.MODEL)
    tool = _first_live(runtime, SessionProducerKind.TOOL)
    if model is not None:
        return runtime.cancel_producer(model, cause="external", caller=caller)
    if tool is None:
        return None
    if tier == "hard":
        return runtime.cancel_producer(tool, cause="external", caller=caller)
    request = InterruptRequested(session_id=session_id, tier=tier, source=caller)
    runtime.start_producer(Initial(SESSION_INPUT, request))
    return dict(SOFT_SIGNAL)


def _first_live(runtime: Runtime, kind: SessionProducerKind) -> str | None:
    live = runtime.live_instances().items()
    return next((instance for instance, its_kind in live if its_kind == kind), None)
