# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The one-shot application runs: register one, say whether it is live, forget the old."""

from __future__ import annotations

import time
from typing import Any

_LINGER_SECONDS = 3600.0


class OneShotRuns:
    def __init__(self) -> None:
        self._runs: dict[str, dict[str, Any]] = {}

    def register(self, run_id: str, handle: dict[str, Any]) -> None:
        self._runs[run_id] = handle

    def get(self, run_id: str) -> dict[str, Any] | None:
        return self._runs.get(run_id)

    def is_live(self, run_id: str) -> bool:
        handle = self._runs.get(run_id)
        return handle is not None and handle["thread"].is_alive()

    def live_run_ids(self) -> set[str]:
        return {run_id for run_id in list(self._runs) if self.is_live(run_id)}

    def forget_finished(self) -> None:
        now = time.time()
        for run_id, handle in list(self._runs.items()):
            if not handle["thread"].is_alive() and now - handle["started_at"] > _LINGER_SECONDS:
                self._runs.pop(run_id, None)
