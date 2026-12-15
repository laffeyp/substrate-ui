# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What stops when a session leaves: the ordered callbacks and the call of each."""

from __future__ import annotations

from collections.abc import Callable


class EndCallbacks:
    def __init__(self) -> None:
        self._callbacks: list[Callable[[str, str], None]] = []

    def register(self, callback: Callable[[str, str], None]) -> None:
        self._callbacks.append(callback)

    def run(self, session_id: str, because: str) -> None:
        for callback in self._callbacks:
            callback(session_id, because)
