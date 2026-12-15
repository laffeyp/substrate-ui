# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The running turns: a turn's handle, and which turn runs for which session and record root."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from substrate import Runtime


class TurnHandle:
    __slots__ = ("loop", "task", "runtime", "pending", "record_root_key")

    def __init__(self) -> None:
        self.record_root_key: str | None = None
        self.loop: asyncio.AbstractEventLoop | None = None
        self.task: asyncio.Task[Any] | None = None
        self.runtime: Runtime | None = None
        self.pending: tuple[str, str] | None = None


def record_root_key(record_root: str | Path) -> str:
    return str(Path(record_root).resolve())


class RunningTurns:
    def __init__(self) -> None:
        self._handles: dict[str, TurnHandle] = {}

    def enter(self, session_id: str, handle: TurnHandle) -> None:
        self._handles[session_id] = handle

    def leave(self, session_id: str) -> None:
        self._handles.pop(session_id, None)

    def get(self, session_id: str) -> TurnHandle | None:
        return self._handles.get(session_id)

    def running_handle_at(self, record_root: str | Path) -> TurnHandle | None:
        key = record_root_key(record_root)
        for handle in list(self._handles.values()):
            if handle.record_root_key == key:
                return handle
        return None
