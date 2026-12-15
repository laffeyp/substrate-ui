# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The turn queue: each session's turn lock, the queue depths and cap, the next turn indices."""

from __future__ import annotations

import threading
from collections.abc import Callable
from pathlib import Path

from topologies.session.session_management.session_catalog.record_status import (
    next_turn_index_from_record,
)


class TurnQueue:
    def __init__(self, cap: int, record_root_of: Callable[[str], Path | None]) -> None:
        self._cap = int(cap)
        self._record_root_of = record_root_of
        self._locks: dict[str, threading.Lock] = {}
        self._depths: dict[str, int] = {}
        self._depth_lock = threading.Lock()
        self._next_index: dict[str, int] = {}

    def lock_for(self, session_id: str) -> threading.Lock:
        return self._locks.setdefault(session_id, threading.Lock())

    def discard_lock(self, session_id: str) -> None:
        self._locks.pop(session_id, None)

    def try_enqueue_turn(self, session_id: str) -> tuple[bool, int]:
        with self._depth_lock:
            depth = self._depths.get(session_id, 0)
            if depth >= self._cap:
                return False, self._cap
            self._depths[session_id] = depth + 1
            return True, depth + 1

    def dequeue_turn(self, session_id: str) -> None:
        with self._depth_lock:
            new_depth = self._depths.get(session_id, 0) - 1
            if new_depth > 0:
                self._depths[session_id] = new_depth
            else:
                self._depths.pop(session_id, None)

    def turn_queue_cap(self) -> int:
        return self._cap

    def next_turn_index(self, session_id: str) -> int:
        cached = self._next_index.get(session_id)
        if cached is not None:
            return cached
        record_root = self._record_root_of(session_id)
        value = next_turn_index_from_record(record_root) if record_root is not None else 0
        self._next_index[session_id] = value
        return value

    def advance_turn_index(self, session_id: str) -> None:
        self._next_index[session_id] = self.next_turn_index(session_id) + 1

    def discard_turn_index(self, session_id: str) -> None:
        self._next_index.pop(session_id, None)
