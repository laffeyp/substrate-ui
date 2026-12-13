# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Triggers the kernel quarantined inside a range of a session's record."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from substrate import read_range

from orchestration.records.record_tail import RECORD_IO_ERRORS

PREDICATE_QUARANTINED_KIND = "substrate.PredicateQuarantined"


@dataclass(frozen=True)
class Quarantine:
    trigger_id: str
    reason: str
    seq: int


def quarantines_in(record_root: Path, first_seq: int, last_seq: int) -> tuple[Quarantine, ...]:
    if last_seq < first_seq:
        return ()
    try:
        return tuple(
            Quarantine(
                trigger_id=str(entry["payload"]["trigger_id"]),
                reason=str(entry["payload"]["reason"]),
                seq=int(entry["seq"]),
            )
            for entry in read_range(record_root, first_seq, last_seq)
            if entry.get("kind") == PREDICATE_QUARANTINED_KIND
        )
    except RECORD_IO_ERRORS:
        return ()
