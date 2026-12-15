# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A record's status: empty, torn or holding envelopes; the session status its tail reads as; the
next turn index."""

from __future__ import annotations

from pathlib import Path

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


def record_state(record_root: Path) -> tuple[str, BaseException | None]:
    if not record_root.exists():
        return ("empty", None)
    if read_first_envelope(record_root) is not None:
        return ("has_envelopes", None)
    try:
        has_any = any(True for _ in read_record(record_root))
    except Exception as exc:  # noqa: BLE001 — reclassify below as torn
        return ("torn", exc)
    return ("has_envelopes" if has_any else "empty", None)


def scan_record_status(record_root: Path) -> SessionStatus:
    if not record_root.exists():
        return SessionStatus.PARKED
    if has_torn_tail(record_root):
        return SessionStatus.INTERRUPTED
    try:
        envelopes = list(read_record(record_root))
    except Exception:  # noqa: BLE001 — a corrupt record is a real state, not a crash
        return SessionStatus.INTERRUPTED
    if not envelopes:
        return SessionStatus.INTERRUPTED
    last = envelopes[-1]
    if last_run_finalised(last):
        return SessionStatus.ENDED
    if last.get("kind", "") == TERMINATION_MATCHED:
        payload = last.get("payload") or {}
        if (
            isinstance(payload, dict)
            and payload.get("decision") == Decision.PAUSE_AWAIT_INPUT.value
        ):
            return SessionStatus.PARKED
    return SessionStatus.INTERRUPTED


def next_turn_index_from_record(record_root: Path) -> int:

    if not record_root.exists():
        return 0
    live = 0
    try:
        for env in read_record(record_root, resolve_blobs=False):
            if env.get("kind") == UserMessage.__name__:
                payload = resolve_blob_payload(env.get("payload") or {}, record_root)
                if not (
                    isinstance(payload, dict)
                    and payload.get("slash_source") == CONTINUED_SLASH_SOURCE
                ):
                    live += 1
    except Exception:  # noqa: BLE001, S110 — mid-write record or torn tail: the messages read so far are counted; boot_scan sees the state one step later.
        pass
    return live
