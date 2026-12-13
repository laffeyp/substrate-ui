# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a record that cannot be read to its end is called in words a person reads: the place by its
seq when the damage is inside the open segment, else the library's own text."""

from __future__ import annotations

from substrate import SegmentDamagedError

SESSION_RECORD = "This session's record"
PLAIN_RECORD = "This record"


def damage_words(cause: BaseException, subject: str = SESSION_RECORD) -> str:
    if isinstance(cause, SegmentDamagedError) and cause.expected_seq is not None:
        return f"{subject} is damaged at seq {cause.expected_seq}. The turns before it still read."
    return f"{subject} cannot be read to its end ({type(cause).__name__}: {cause})."
