# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors of the command line's client: no daemon answers, or it answers with a refusal."""

from __future__ import annotations

from typing import Any


class DaemonNotRunningError(Exception):
    pass


class DaemonError(Exception):
    def __init__(self, status: int, body: dict[str, Any]) -> None:
        super().__init__(f"daemon returned {status}: {body}")
        self.status = status
        self.body = body

    @property
    def said(self) -> str:
        detail = self.body.get("detail")
        return detail if isinstance(detail, str) else str(self.body)
