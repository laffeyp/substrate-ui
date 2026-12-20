# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The old path of the words the session routes answer with, kept for the modules that import it."""

from __future__ import annotations

from daemon.exchange import RECORD_TORN
from daemon.sessions.lifecycle import (
    FRESH_SESSION_NEVER_OPENED,
    SESSION_DELETED,
    SESSION_ENDED_MID_TURN,
)
from substrate_boundary import SESSION_ENDED_MID_DELEGATE

__all__ = [
    "FRESH_SESSION_NEVER_OPENED",
    "RECORD_TORN",
    "SESSION_DELETED",
    "SESSION_ENDED_MID_DELEGATE",
    "SESSION_ENDED_MID_TURN",
]
