# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn: the message posted to a session, its refusals, and the MCP calls a session makes."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, cast

from signals_gen import Signal
from session_errors import RECORD_TORN, SESSION_DELETED, SESSION_ENDED_MID_TURN
from orchestration.registry.manifest import SessionManifest, SessionStatus
from orchestration.turns.dispatcher import SessionEndedMidTurn, TornRecordOnResume
from orchestration.drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from orchestration.inputs.attachments import resolve_attachments
from orchestration.sessions import Sessions
from daemon.exchange import Exchange
from orchestration.records.record_tail import tail_seq
from orchestration.vocabulary.refusals import Stopping
from daemon.trace import TRACE, report_quarantines


_SKILL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")


def answer_turn_refusal(h: Exchange, exc: Exception) -> None:
    if isinstance(exc, Stopping):
        h.error(503, str(exc))
        return
    h.json(
        {"ok": False, "status": SessionStatus.ENDED, "error": SESSION_ENDED_MID_TURN},
        410,
    )


def session_turn(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        if h.app.sessions.catalog.has_session_dir(session_id):
            h.json(
                {
                    "ok": False,
                    "status": SessionStatus.ENDED,
                    "error": SESSION_DELETED,
                },
                410,
            )
            return
        h.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    text = str(body.get("text") or "")
    if not text:
        h.error(400, "POST /api/session/<id>/turn requires body {'text': '...'}")
        return
    context_raw = body.get("context")
    context_slice: dict[str, Any] | None = None
    if context_raw is not None:
        if not isinstance(context_raw, dict):
            h.error(400, "context must be an object or absent")
            return
        seq_range = context_raw.get("parent_seq_range")
        if not (
            isinstance(seq_range, list)
            and len(seq_range) == 2
            and all(isinstance(x, int) for x in seq_range)
        ):
            h.error(
                400,
                "context.parent_seq_range must be [lo, hi] with two integers",
            )
            return
        kinds = context_raw.get("kinds", [])
        if not (isinstance(kinds, list) and all(isinstance(k, str) for k in kinds)):
            h.error(400, "context.kinds must be a list of strings")
            return
        context_slice = {
            "parent_seq_range": tuple(seq_range),
            "kinds": tuple(kinds),
        }
    skill_raw = body.get("skill")
    slash_source = "daemon"
    if skill_raw is not None:
        if not isinstance(skill_raw, str) or not skill_raw:
            h.error(400, "skill must be a non-empty string or absent")
            return
        if not _SKILL_NAME.fullmatch(skill_raw):
            h.error(400, f"skill name {skill_raw!r} must be letters, digits, '-' or '_'")
            return
        slash_source = f"skill:{skill_raw}"
    if body.get("driver_command"):
        driver_name = cast(SessionManifest, h.app.sessions.catalog.get(session_id)).driver
        if not (KNOWN_CLI_ADAPTERS.get(driver_name) or {}).get("slash_commands"):
            h.error(400, f"This driver has no slash commands ({driver_name}).")
            return
        if not text.startswith("/"):
            h.error(400, "a driver command starts with /")
            return
        slash_source = "driver"
    try:
        attachments, references = resolve_attachments(
            body.get("attachments"), Path(manifest.workspace), Path(manifest.record_root)
        )
    except (ValueError, OSError) as exc:
        h.error(400, str(exc))
        return
    admitted, position = h.app.sessions.turn_queue.try_enqueue_turn(session_id)
    if not admitted:
        cap = h.app.sessions.turn_queue.turn_queue_cap()
        h.json(
            {
                "ok": False,
                "error": "session queue full",
                "queue_position": position,
                "queue_cap": cap,
            },
            429,
        )
        return
    seq_at_start = tail_seq(Path(manifest.record_root))
    from substrate_boundary import UserMessage as SessionUserMessage

    def _build(_manifest: Any, record_root_locked: Path) -> Any:
        h.app.program_stop.refuse_turn_while_stopping()
        next_turn_index = cast(Sessions, h.app.sessions).turn_queue.next_turn_index(session_id)
        TRACE.emit(
            Signal.TURN_ACCEPTED,
            {
                "session_id": session_id,
                "turn_index": next_turn_index,
                "attachments": len(attachments),
                "by_reference": len(references),
                "references": list(references),
            },
        )
        assembled_prompt = ""
        if context_slice is not None and record_root_locked.exists():
            from substrate_boundary import prefix_context_slice

            sliced = prefix_context_slice(record_root_locked, text, context_slice)
            assembled_prompt = sliced if sliced != text else ""
        return SessionUserMessage(
            text=text,
            turn_index=next_turn_index,
            assembled_prompt=assembled_prompt,
            slash_source=slash_source,
            attachments=attachments,
        )

    try:
        try:
            updated_manifest, root_after = h.app.sessions.dispatcher.turn_sync(
                session_id, resume_event_builder=_build
            )
        except (Stopping, SessionEndedMidTurn) as refusal:
            answer_turn_refusal(h, refusal)
            return
        except TornRecordOnResume as exc:
            h.json(
                {
                    "ok": False,
                    "status": SessionStatus.INTERRUPTED,
                    "error": RECORD_TORN,
                    "detail": str(exc),
                },
                410,
            )
            return
        except Exception as exc:  # noqa: BLE001 — anything else is a 500 naming its type
            h.fault(exc)
            return
        final_seq = tail_seq(root_after)
        report_quarantines(session_id, root_after, seq_at_start + 1, final_seq)
        h.json(
            {
                "seq": seq_at_start,
                "status": updated_manifest.status,
                "final_seq": final_seq,
                "record": str(root_after),
            }
        )
    finally:
        h.app.sessions.turn_queue.dequeue_turn(session_id)


def session_mcp(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None or h.app.sessions.catalog.get(session_id) is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        message = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    reply = h.app.sessions.channels.handle_jsonrpc(session_id, message)
    if reply is None:
        h.send(202, b"", "application/json")
        return
    h.json(reply)
