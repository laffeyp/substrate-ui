# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Wire-error string constants for `/api/session/*` responses.

TECH-SPEC §7 defines the JSON error envelope carries an `error` field
whose value is a short lowercase-with-underscores tag. The tag is part
of the wire contract — clients switch on it. Sprint 224a extracts these
tags as importable constants so:

  - server.py writes the constant, not a literal.
  - tests assert against the constant, not a literal.
  - A rename fails at the symbol name (compile-time) instead of silently
    passing CI when both sides ship the same misspelling.

Add a new tag by adding a new constant here; both sides pick it up on
the next import. Do not embed these strings anywhere else in the tree.
"""

from __future__ import annotations


from substrate_boundary import (
    SESSION_ENDED_MID_DELEGATE as SESSION_ENDED_MID_DELEGATE,
)

SESSION_DELETED = "session_deleted"

SESSION_ENDED_MID_TURN = "session_ended_mid_turn"

RECORD_TORN = "record_torn"

FRESH_SESSION_NEVER_OPENED = "fresh_session_never_opened"


__all__ = [
    "FRESH_SESSION_NEVER_OPENED",
    "RECORD_TORN",
    "SESSION_DELETED",
    "SESSION_ENDED_MID_DELEGATE",
    "SESSION_ENDED_MID_TURN",
]
