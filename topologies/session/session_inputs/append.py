# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An event from outside on a session's record: written at rest under the turn lock, or started in
the live run, with the wait between the two. A start the run has not begun when the wait ends is
cancelled, and one that has begun is followed until its event is on the record or the turn is over,
so one call writes the event once or not at all."""

from __future__ import annotations

import asyncio
import concurrent.futures
import time
from pathlib import Path
from typing import Any

from substrate import (
    CRCMismatchError,
    Initial,
    RecordGapError,
    Runtime,
    append_input,
    read_last_envelope,
    read_range,
)
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_inputs.input_producer import SessionInput
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_records.record_tail import RECORD_IO_ERRORS
from topologies.session.session_records.record_tail import tail_seq
from topologies.session.turn_execution.dispatcher import refuse_torn_record
from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.handles import TurnHandle
from topologies.session.turn_execution.queue import TurnQueue

LIVE_ANSWER_SECONDS = 1.0
LOCK_RETRY_SECONDS = 0.05
RECORD_RETRY_SECONDS = 0.01


def _start(
    runtime: Runtime, event: SessionInput, answer: concurrent.futures.Future[str | None]
) -> None:
    if not answer.set_running_or_notify_cancel():
        return
    try:
        is_running = runtime.is_running()
        started = runtime.start_producer(Initial(SESSION_INPUT, event)) if is_running else None
        answer.set_result(started)
    except Exception as exc:  # noqa: BLE001 — carried to the thread that asked
        answer.set_exception(exc)


def _started_instance(
    runtime: Runtime, loop: asyncio.AbstractEventLoop, event: SessionInput
) -> str | None:
    answer: concurrent.futures.Future[str | None] = concurrent.futures.Future()
    try:
        loop.call_soon_threadsafe(_start, runtime, event, answer)
    except RuntimeError:
        return None
    try:
        return answer.result(timeout=LIVE_ANSWER_SECONDS)
    except concurrent.futures.TimeoutError:
        return None if answer.cancel() else answer.result()


def _has_its_event(record_root: Path, after: int, instance: str) -> bool:
    last = read_last_envelope(record_root)
    if last is None:
        return False
    written = read_range(record_root, after + 1, int(last["seq"]))
    return any((event["producer"] or {}).get("instance") == instance for event in written)


class EventAppender:
    def __init__(
        self, catalog: SessionCatalog, turn_queue: TurnQueue, running_turns: RunningTurns
    ) -> None:
        self._catalog = catalog
        self._turn_queue = turn_queue
        self._running_turns = running_turns

    def append_event(
        self, session_id: str, event: SessionInput, *, timeout_seconds: float = 30.0
    ) -> dict[str, Any]:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        record_root = Path(manifest.record_root)
        turn_lock = self._turn_queue.lock_for(session_id)
        deadline = time.monotonic() + timeout_seconds
        while True:
            if turn_lock.acquire(blocking=False):
                try:
                    return self._write_at_rest(session_id, record_root, event)
                finally:
                    turn_lock.release()
            if self._is_written_live(session_id, record_root, event):
                return {"written": "live", "seq": None}
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(
                    f"append_event({session_id!r}): no running turn and the per-session lock "
                    f"not acquired within {timeout_seconds}s"
                )
            if turn_lock.acquire(timeout=min(LOCK_RETRY_SECONDS, remaining)):
                turn_lock.release()

    def _write_at_rest(
        self, session_id: str, record_root: Path, event: SessionInput
    ) -> dict[str, Any]:
        try:
            seq = append_input(record_root, Initial(SESSION_INPUT, event))
        except (RecordGapError, CRCMismatchError) as exc:
            raise refuse_torn_record(self._catalog, session_id, record_root, exc) from exc
        self._catalog.update(session_id, status=SessionStatus.PARKED)
        return {"written": "at_rest", "seq": seq}

    def _is_written_live(self, session_id: str, record_root: Path, event: SessionInput) -> bool:
        handle = self._running_turns.get(session_id)
        if handle is None or handle.runtime is None or handle.loop is None:
            return False
        after = tail_seq(record_root)
        instance = _started_instance(handle.runtime, handle.loop, event)
        if instance is None:
            return False
        return self._reaches_the_record(session_id, handle, record_root, after, instance)

    def _reaches_the_record(
        self, session_id: str, handle: TurnHandle, record_root: Path, after: int, instance: str
    ) -> bool:
        while True:
            is_turn_over = self._running_turns.get(session_id) is not handle
            try:
                if _has_its_event(record_root, after, instance):
                    return True
            except RECORD_IO_ERRORS:
                if is_turn_over:
                    raise
            if is_turn_over:
                return False
            time.sleep(RECORD_RETRY_SECONDS)
