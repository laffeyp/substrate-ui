# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An external event on a session's record: written at rest under the turn lock, or injected into
the live run, with the wait between the two."""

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
from orchestration.registry.catalog import SessionCatalog
from orchestration.runs.run_sequence import last_run_finalised
from orchestration.turns.dispatcher import refuse_torn_record
from orchestration.turns.handles import RunningTurns
from orchestration.turns.queue import TurnQueue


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
                fut: concurrent.futures.Future[bool] = concurrent.futures.Future()
                live_runtime = runtime

                def _inject() -> None:
                    try:
                        if not live_runtime.is_running():
                            fut.set_result(False)
                            return
                        live_runtime.inject_event(event)
                        fut.set_result(True)
                    except Exception as exc:  # noqa: BLE001 — carry to the caller thread
                        fut.set_exception(exc)

                try:
                    loop.call_soon_threadsafe(_inject)
                    if fut.result(timeout=1.0):
                        return {"written": "live", "seq": None}
                except (RuntimeError, concurrent.futures.TimeoutError):
                    pass
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError(
                    f"append_event({session_id!r}): no running turn and the per-session lock "
                    f"not acquired within {timeout_seconds}s"
                )
            if threading_lock.acquire(timeout=min(0.05, remaining)):
                threading_lock.release()
