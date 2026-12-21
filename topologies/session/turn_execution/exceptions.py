# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors a turn ends in: the session went, is busy, is new, or has a damaged record."""

from __future__ import annotations

from pathlib import Path

from topologies.session.session_records.damage import damage_words


class SessionEndedMidTurnError(Exception):
    pass


class SessionBusyError(TimeoutError):
    pass


class FreshSessionRequiresUserMessageError(Exception):
    pass


class TornRecordOnResumeError(Exception):
    def __init__(self, session_id: str, record_root: Path, cause: BaseException) -> None:
        super().__init__(
            f"{damage_words(cause)} Nothing was written to it. "
            f"A new session can be opened; this one can be deleted."
        )
        self.session_id = session_id
        self.record_root = record_root
        self.cause = cause
