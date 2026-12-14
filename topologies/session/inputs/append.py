# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An external event on a session's record: written at rest under the turn lock, or injected into
the live run, with the wait between the two. An injection the run has not begun when the wait ends
is cancelled before another way is tried, so one call writes the event once or not at all."""

from __future__ import annotations

import concurrent.futures
import time
from pathlib import Path
from typing import Any

from substrate import (
    CRCMismatchError,
    RecordGapError,
    RecordNotAtRestError,
    append_at_rest,
    read_last_envelope,
)
from topologies.session.registry.catalog import SessionCatalog
from topologies.session.runs.run_sequence import last_run_finalised
from topologies.session.turns.dispatcher import refuse_torn_record
from topologies.session.turns.handles import RunningTurns
from topologies.session.turns.queue import TurnQueue

LIVE_ANSWER_SECONDS = 1.0


def _inject(runtime: Any, event: Any, answer: concurrent.futures.Future[bool]) -> None:
    if not answer.set_running_or_notify_cancel():
        return
    try:
        if not runtime.is_running():
            answer.set_result(False)
            return
        runtime.inject_event(event)
        answer.set_result(True)
    except Exception as exc:  # noqa: BLE001 — carry to the caller thread
        answer.set_exception(exc)


def _was_injected(answer: concurrent.futures.Future[bool]) -> bool:
    try:
        return answer.result(timeout=LIVE_ANSWER_SECONDS)
    except concurrent.futures.TimeoutError:
        if answer.cancel():
            return False
        return answer.result()


class EventAppender:
    def __init__(
        self, catalog: SessionCatalog, turn_queue: TurnQueue, running_turns: RunningTurns
    ) -> None:
        self._catalog = catalog
        self._turn_queue = turn_queue
        self._running_turns = running_turns

    def _write_at_rest(self, session_id: str, record_root: Path, event: Any) -> dict[str, Any]:
        if last_run_finalised(read_last_envelope(record_root)):
            raise RecordNotAtRestError(
                f"the session's record at {record_root} ended with RunFinalised; "
                f"an edit does not start a new run"
            )
        try:
            return {"written": "at_rest", "seq": append_at_rest(record_root, event)}
        except (RecordGapError, CRCMismatchError) as exc:
            raise refuse_torn_record(self._catalog, session_id, record_root, exc) from exc

    def append_event(
        self, session_id: str, event: Any, *, timeout_seconds: float = 30.0
    ) -> dict[str, Any]:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        record_root = Path(manifest.record_root)
        threading_lock = self._turn_queue.lock_for(session_id)
        deadline = time.monotonic() + timeout_seconds
        while True:
            if threading_lock.acquire(blocking=False):
                try:
                    return self._write_at_rest(session_id, record_root, event)
                finally:
                    threading_lock.release()
            handle = self._running_turns.get(session_id)
            runtime = handle.runtime if handle is not None else None
            loop = handle.loop if handle is not None else None
            if runtime is not None and loop is not None:
                answer: concurrent.futures.Future[bool] = concurrent.futures.Future()
                try:
                    loop.call_soon_threadsafe(_inject, runtime, event, answer)
                    if _was_injected(answer):
                        return {"written": "live", "seq": None}
                except RuntimeError:
                    pass
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(
                    f"append_event({session_id!r}): no running turn and the per-session lock "
                    f"not acquired within {timeout_seconds}s"
                )
            if threading_lock.acquire(timeout=min(0.05, remaining)):
                threading_lock.release()
