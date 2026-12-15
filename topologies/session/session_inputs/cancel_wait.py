# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A cancel and its landing: the interrupt, then a wait until its cancel is on the record, read on
from the record's tail as it stood before the interrupt was sent."""

from __future__ import annotations

import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_records.record_tail import RECORD_IO_ERRORS
from topologies.session.session_records.record_tail import tail_seq
from substrate import PRODUCER_CANCELLED, LiveRecord, attach

POLL_SECONDS = 0.05


@dataclass(frozen=True)
class CancelOutcome:
    reference: dict[str, Any] | None
    landed: bool
    pending: bool
    signal: bool


def _new_envelopes(follower: LiveRecord) -> list[dict[str, Any]]:
    try:
        return follower.read_new()
    except RECORD_IO_ERRORS:
        return []


def _cancels_instance(envelope: dict[str, Any], instance: str) -> bool:
    producer = (envelope.get("payload") or {}).get("producer")
    return isinstance(producer, dict) and producer.get("instance") == instance


def _wait_for_cancel(
    record_root: Path, cursor: int, pending: bool, instance: str, max_wait: float
) -> bool:
    follower = attach(record_root)
    deadline = time.monotonic() + max_wait
    while True:
        for envelope in _new_envelopes(follower):
            if envelope.get("kind") != PRODUCER_CANCELLED or int(envelope["seq"]) <= cursor:
                continue
            if pending or _cancels_instance(envelope, instance):
                return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        time.sleep(min(POLL_SECONDS, remaining))


def cancel_and_wait(
    interrupter: Interrupter,
    session_id: str,
    tier: str,
    record_root: Path,
    max_wait: float,
    *,
    in_descent: bool = False,
) -> CancelOutcome:
    cursor = tail_seq(record_root) if max_wait > 0 else -1
    reference = interrupter.interrupt(
        session_id, tier=tier, record_root=str(record_root) if in_descent else None
    )
    if reference is None:
        return CancelOutcome(None, False, False, False)
    pending = reference.get("kind") == "pending"
    signal = reference.get("kind") == "signal"
    landed = signal
    if not signal and max_wait > 0:
        landed = _wait_for_cancel(
            record_root, cursor, pending, str(reference.get("instance", "")), max_wait
        )
    return CancelOutcome(reference, landed, pending, signal)
