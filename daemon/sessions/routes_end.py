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
from substrate_boundary import (
    FreshSessionRequiresUserMessage,
    SessionEndedMidTurn,
    SessionStatus,
    TornRecordOnResume,
    api,
)
from daemon.exchange import Exchange
from daemon.record_io import RECORD_IO_ERRORS, tail_seq
from daemon.sessions.lifecycle import interrupt_then_end


def _session_end(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/end, optional body {"source": "user_end"?}. Ends the session's
    descendants, then the session: SessionEndRequested(session_id, source) goes in as the
    resume event, the session topology's `end-on-user-end` trigger routes it to the
    `session_end` producer, which emits SessionEnded, and `turn_sync` sets the manifest to
    "ended". Returns {seq, status: "ended", final_seq, record}; 404 for an unknown session,
    410 for one that ended mid-request.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    # The body is optional; {"source": "..."} names the source, which lands on the
    # SessionEndRequested payload.
    source = "user_end"
    try:
        body = h.read_json_body()
        if isinstance(body.get("source"), str) and body["source"]:
            source = str(body["source"])
    except ValueError as exc:
        h.error(400, str(exc))
        return

    # End the descendants first (delegate children nest; deepest first). A failure on one
    # child is logged and skipped, so a stuck child does not block the parent's SessionEnded.
    children = h.app.registry.descendants(session_id)
    for child_manifest in children:
        try:
            interrupt_then_end(h.app, child_manifest.session_id, "composite_parent_end", 30.0)
        except FreshSessionRequiresUserMessage:
            h.app.registry.update_status(child_manifest.session_id, SessionStatus.ENDED)
        except Exception:  # noqa: BLE001 — a child's failure must not block the parent
            traceback.print_exc()

    # The record's tail seq before the request.
    seq_at_start = tail_seq(Path(manifest.record_root))

    try:
        updated_manifest, root_after = interrupt_then_end(h.app, session_id, source, 60.0)
    except SessionEndedMidTurn:
        h.json({"status": SessionStatus.ENDED, "error": SESSION_ENDED_MID_TURN}, 410)
        return
    except FreshSessionRequiresUserMessage:
        # A fresh session that never opened its record cannot take a SessionEndRequested (not
        # a UserMessage), so the manifest goes to "ended" here without opening it, as
        # shutdown_all_sessions does.
        h.app.registry.update_status(session_id, SessionStatus.ENDED)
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


def _session_interrupt(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/interrupt: cancel the running turn's model producer.

    Dispatches `Runtime.cancel_producer`, then polls the record for the `ProducerCancelled`
    envelope for up to `?max_wait_ms=` (default 3000, capped at 30000; 0 skips the poll).
    `?tier=soft|hard` (default hard) picks the interrupt tier. `?record_root=<path>` routes it
    to a delegate child's runtime instead of the session's.

    Response, with `producer` the dispatched ref and `session_id`:
      `{"interrupted": true, "landed": true, ...}`: the envelope is on the record.
      `{"interrupted": true, "landed": false, ...}`: dispatched, envelope not on the record
        within the wait; the client watches `/events` for it.
      `{"interrupted": false, "landed": false, ...}`: no live producer (an idle session).

    404 on an unknown session_id.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    # A non-integer max_wait_ms is a 400.
    try:
        raw = parse_qs(urlparse(h.path).query).get("max_wait_ms", ["3000"])[0]
        max_wait_ms = max(0, min(30000, int(raw)))
    except ValueError:
        h.error(400, f"max_wait_ms must be an integer, got {raw!r}")
        return
    # `?tier=soft|hard`; an absent tier is "hard".
    qs = parse_qs(urlparse(h.path).query)
    tier_raw = qs.get("tier", ["hard"])[0]
    if tier_raw not in ("soft", "hard"):
        h.error(400, f"tier must be 'soft' or 'hard', got {tier_raw!r}")
        return
    # `?record_root=<path>` routes the interrupt to a delegate child's runtime; the client
    # sends it when the pane is descended into a delegate. Empty or absent means the
    # session's own record.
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
        except RECORD_IO_ERRORS:  # the record may be mid-write
            return []

    cancels_before = len(_cancels())
    ref = h.app.registry.interrupt(session_id, tier=tier_raw, record_root=record_root_arg)
    if ref is None:
        h.json({"interrupted": False, "landed": False, "session_id": session_id})
        return
    # The turn is in flight but its loop cannot take the cancel yet (a bootstrap is reading the
    # record). The cancel runs once the loop frees; it names no instance, so the poll below
    # looks for any ProducerCancelled that lands after the request.
    pending = isinstance(ref, dict) and ref.get("kind") == "pending"
    # Poll every 50 ms, up to max_wait_ms. landed=true means a ProducerCancelled naming the
    # dispatched instance is on disk.
    landed = False
    if max_wait_ms > 0:
        deadline = time.monotonic() + (max_wait_ms / 1000.0)
        target_instance = str(ref.get("instance", ""))
        # record_root is the child's record in descent scope, the session's otherwise.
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
    # A soft tier (ref kind "signal") is received while a tool runs; the model reads the
    # InterruptRequested envelope on its next turn. It counts as landed.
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
