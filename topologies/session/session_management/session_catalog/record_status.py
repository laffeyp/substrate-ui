# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A record's status: empty, torn or holding envelopes; the session status its tail reads as; the
next turn index."""

from __future__ import annotations

from enum import StrEnum
from pathlib import Path
from typing import Any

from substrate import (
    Decision,
    TERMINATION_MATCHED,
    has_torn_tail,
    read_first_envelope,
    read_record,
    resolve_blob_payload,
)
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_records.run_lineage.run_sequence import last_run_finalised
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE


class RecordState(StrEnum):
    EMPTY = "empty"
    TORN = "torn"
    HAS_ENVELOPES = "has_envelopes"


def record_state(record_root: Path) -> tuple[RecordState, BaseException | None]:
    if not record_root.exists():
        return RecordState.EMPTY, None
    if read_first_envelope(record_root) is not None:
        return RecordState.HAS_ENVELOPES, None
    try:
        holds_any = any(True for _ in read_record(record_root))
    except Exception as exc:  # noqa: BLE001 — whatever stops the read is the cause of a torn record
        return RecordState.TORN, exc
    return (RecordState.HAS_ENVELOPES if holds_any else RecordState.EMPTY), None


def scan_record_status(record_root: Path) -> SessionStatus:
    if not record_root.exists():
        return SessionStatus.PARKED
    if has_torn_tail(record_root):
        return SessionStatus.INTERRUPTED
    try:
        envelopes = list(read_record(record_root))
    except Exception:  # noqa: BLE001 — a corrupt record is a real state, not a crash
        return SessionStatus.INTERRUPTED
    return _status_after(envelopes[-1]) if envelopes else SessionStatus.INTERRUPTED


def _status_after(last: dict[str, Any]) -> SessionStatus:
    if last_run_finalised(last):
        return SessionStatus.ENDED
    payload = last.get("payload")
    if (
        last.get("kind") == TERMINATION_MATCHED
        and isinstance(payload, dict)
        and payload.get("decision") == Decision.PAUSE_AWAIT_INPUT.value
    ):
        return SessionStatus.PARKED
    return SessionStatus.INTERRUPTED


def next_turn_index_from_record(record_root: Path) -> int:
    if not record_root.exists():
        return 0
    live = 0
    try:
        for envelope in read_record(record_root, resolve_blobs=False):
            live += _is_live_message(envelope, record_root)
    except Exception:  # noqa: BLE001, S110 — mid-write record or torn tail: the messages read so far are counted; boot_scan sees the state one step later.
        pass
    return live


def _is_live_message(envelope: dict[str, Any], record_root: Path) -> bool:
    if envelope.get("kind") != UserMessage.__name__:
        return False
    payload = resolve_blob_payload(envelope.get("payload") or {}, record_root)
    return not (isinstance(payload, dict) and payload.get("slash_source") == CONTINUED_SLASH_SOURCE)
