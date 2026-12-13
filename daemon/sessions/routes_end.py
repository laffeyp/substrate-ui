# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Ending a session, and interrupting the turn it is running."""

from __future__ import annotations

import time
import traceback
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from session_errors import FRESH_SESSION_NEVER_OPENED, RECORD_TORN, SESSION_ENDED_MID_TURN
from substrate_boundary import api
from orchestration.registry.manifest import SessionStatus
from orchestration.turns.dispatcher import (
    FreshSessionRequiresUserMessage,
    SessionEndedMidTurn,
    TornRecordOnResume,
)
from daemon.exchange import Exchange
from orchestration.records.record_tail import RECORD_IO_ERRORS, tail_seq
from daemon.sessions.lifecycle import interrupt_then_end
from orchestration.runs import parent_links


def session_end(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    source = "user_end"
    try:
        body = h.read_json_body()
        if isinstance(body.get("source"), str) and body["source"]:
            source = str(body["source"])
    except ValueError as exc:
        h.error(400, str(exc))
        return

    children = parent_links.descendants(h.app.sessions.catalog.list_all(), session_id)
    for child_manifest in children:
        try:
            interrupt_then_end(h.app, child_manifest.session_id, "composite_parent_end", 30.0)
        except FreshSessionRequiresUserMessage:
            h.app.sessions.catalog.update(child_manifest.session_id, status=SessionStatus.ENDED)
        except Exception:  # noqa: BLE001 — a child's failure must not block the parent
            traceback.print_exc()

    seq_at_start = tail_seq(Path(manifest.record_root))

    try:
        updated_manifest, root_after = interrupt_then_end(h.app, session_id, source, 60.0)
    except SessionEndedMidTurn:
        h.json({"status": SessionStatus.ENDED, "error": SESSION_ENDED_MID_TURN}, 410)
        return
    except FreshSessionRequiresUserMessage:
        h.app.sessions.catalog.update(session_id, status=SessionStatus.ENDED)
        h.json(
            {
                "seq": seq_at_start,
                "status": SessionStatus.ENDED,
                "final_seq": seq_at_start,
                "record": manifest.record_root,
                "reason": FRESH_SESSION_NEVER_OPENED,
            }
        )
        return
    except TornRecordOnResume as exc:
        h.json({"status": SessionStatus.INTERRUPTED, "error": RECORD_TORN, "detail": str(exc)}, 410)
        return
    except Exception as exc:  # noqa: BLE001 — anything else is a 500 naming its type
        h.fault(exc)
        return
    final_seq = tail_seq(root_after)
    h.json(
        {
            "seq": seq_at_start,
            "status": updated_manifest.status,
            "final_seq": final_seq,
            "record": str(root_after),
        }
    )


def session_interrupt(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        raw = parse_qs(urlparse(h.path).query).get("max_wait_ms", ["3000"])[0]
        max_wait_ms = max(0, min(30000, int(raw)))
    except ValueError:
        h.error(400, f"max_wait_ms must be an integer, got {raw!r}")
        return
    qs = parse_qs(urlparse(h.path).query)
    tier_raw = qs.get("tier", ["hard"])[0]
    if tier_raw not in ("soft", "hard"):
        h.error(400, f"tier must be 'soft' or 'hard', got {tier_raw!r}")
        return
    record_root_raw = qs.get("record_root", [""])[0].strip()
    record_root_arg = record_root_raw or None
    record_root = Path(record_root_arg) if record_root_arg else Path(manifest.record_root)

    def _cancels() -> list[dict[str, Any]]:
        try:
            return [
                env
                for env in api.read_record(record_root)
                if env.get("kind") == api.PRODUCER_CANCELLED
            ]
        except RECORD_IO_ERRORS:
            return []

    cancels_before = len(_cancels())
    ref = h.app.sessions.interrupter.interrupt(
        session_id, tier=tier_raw, record_root=record_root_arg
    )
    if ref is None:
        h.json({"interrupted": False, "landed": False, "session_id": session_id})
        return
    pending = isinstance(ref, dict) and ref.get("kind") == "pending"
    landed = False
    if max_wait_ms > 0:
        deadline = time.monotonic() + (max_wait_ms / 1000.0)
        target_instance = str(ref.get("instance", ""))
        while time.monotonic() < deadline:
            cancels = _cancels()
            if pending:
                landed = len(cancels) > cancels_before
            else:
                landed = any(
                    isinstance((env.get("payload") or {}).get("producer"), dict)
                    and env["payload"]["producer"].get("instance") == target_instance
                    for env in cancels
                )
            if landed:
                break
            time.sleep(0.05)
    is_signal = isinstance(ref, dict) and ref.get("kind") == "signal"
    h.json(
        {
            "interrupted": True,
            "landed": landed or is_signal,
            "pending": pending,
            "tier": tier_raw,
            "signal": is_signal,
            "producer": ref,
            "session_id": session_id,
            "scope": "descent" if record_root_arg else "session",
            "record_root": record_root_arg or "",
        }
    )
