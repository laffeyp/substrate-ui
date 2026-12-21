# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Deleting a session: interrupt a running turn, take the turn lock, remove the session, drop and
release the lock, then run the end callbacks. Any other order races a live turn."""

from __future__ import annotations

from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.turn_execution.queue import TurnQueue

TURN_LOCK_SECONDS = 30


class SessionRemoval:
    def __init__(
        self,
        catalog: SessionCatalog,
        interrupter: Interrupter,
        turn_queue: TurnQueue,
        end_callbacks: EndCallbacks,
    ) -> None:
        self._catalog = catalog
        self._interrupter = interrupter
        self._turn_queue = turn_queue
        self._end_callbacks = end_callbacks

    def delete(self, session_id: str) -> SessionManifest:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        if manifest.status == SessionStatus.RUNNING:
            self._interrupter.interrupt(session_id, tier="hard")
        turn_lock = self._turn_queue.lock_for(session_id)
        if not turn_lock.acquire(timeout=TURN_LOCK_SECONDS):
            raise TimeoutError(
                f"delete({session_id!r}): per-session lock not acquired within "
                f"{TURN_LOCK_SECONDS}s (an in-flight turn is still running)"
            )
        try:
            manifest = self._catalog.remove(session_id)
            self._turn_queue.discard_lock(session_id)
        finally:
            turn_lock.release()
        self._end_callbacks.run(session_id, "its session was deleted")
        return manifest
