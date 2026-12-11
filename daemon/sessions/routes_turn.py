# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn: the message posted to a session, its refusals, and the MCP calls a session makes."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, cast

from signals_gen import Signal
from session_errors import RECORD_TORN, SESSION_DELETED, SESSION_ENDED_MID_TURN
from substrate_boundary import (
    SessionEndedMidTurn,
    SessionManifest,
    SessionRegistry,
    SessionStatus,
    TornRecordOnResume,
)
from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS
from daemon.exchange import Exchange
from daemon.record_io import tail_seq
from daemon.sessions.attachments import resolve_attachments
from daemon.sessions.lifecycle import DaemonStopping, refuse_turn_while_stopping
from daemon.trace import TRACE


# A skill name is one path component the kernel resolves under a skills directory.
_SKILL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")


def answer_turn_refusal(h: Exchange, exc: Exception) -> None:
    """Answer the two refusals every turn route shares: the daemon is stopping (503) or the
    session ended mid-turn (410). The routes call `turn_sync` themselves, so a fault inside it
    names their frame (`fault_where`, SERVER_FAULTED.where)."""
    if isinstance(exc, DaemonStopping):
        h.error(503, str(exc))
        return
    h.json(
        {"ok": False, "status": SessionStatus.ENDED, "error": SESSION_ENDED_MID_TURN},
        410,
    )


def session_turn(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/turn. Body {"text": "hello"}, plus optional `context`, `skill`,
    `driver_command` and `attachments`, each {kind, label, ref, span?}, which go on the
    UserMessage with the text (`resolve_attachments`). Runs one turn through
    SessionRegistry.turn_sync, the seam the delegate wire uses; a per-session threading.Lock
    serializes concurrent callers. Returns {seq, status, final_seq, record}.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    # A session that was live and is now gone is 410: its record directory stays but its
    # manifest is popped, so a caller that hits /turn after the DELETE gets 410, not 404. A
    # session that never existed is 404.
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        if h.app.registry.has_session_dir(session_id):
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
    # Ended sessions are resumable: turn_sync flips SessionStatus.ENDED to PARKED under the
    # lock and continues the record, so the server does not pre-reject them.
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    text = str(body.get("text") or "")
    if not text:
        h.error(400, "POST /api/session/<id>/turn requires body {'text': '...'}")
        return
    # Optional `context`: {"parent_seq_range": [int, int], "kinds": [str, ...]}. The daemon
    # reads that seq range of this session's own record, filtered by kinds and capped at
    # 8 KiB (delegate's rule), and prefixes it to UserMessage.assembled_prompt;
    # UserMessage.text stays the raw user text.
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
    # `/dellm` sends {"skill": "dellm"}: the turn's UserMessage carries slash_source
    # "skill:<name>", and the session loads the skill before the model starts.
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
    # `//<command>` sends {"text": "/<command>", "driver_command": true}. Only a driver whose
    # profile takes slash commands gets it, as written; the model's history leaves the turn out.
    if body.get("driver_command"):
        driver_name = cast(
            SessionManifest, cast(SessionRegistry, h.app.registry).get(session_id)
        ).driver
        if not (KNOWN_CLI_ADAPTERS.get(driver_name) or {}).get("slash_commands"):
            h.error(400, f"This driver has no slash commands ({driver_name}).")
            return
        if not text.startswith("/"):
            h.error(400, "a driver command starts with /")
            return
        slash_source = "driver"
    # Resolve attachments now, so a bad one is a 400 before the turn queues. Only a malformed
    # one or a path outside the workspace is bad.
    try:
        attachments, by_reference = resolve_attachments(
            body.get("attachments"), Path(manifest.workspace), Path(manifest.record_root)
        )
    except (ValueError, OSError) as exc:
        h.error(400, str(exc))
        return
    # Per-session queue cap: the counter is incremented under the registry's fast lock, and
    # the (cap+1)th caller gets 429 at once, without blocking. Every admission must pair with
    # dequeue_turn in a `finally`, or the counter leaks.
    admitted, position = h.app.registry.try_enqueue_turn(session_id)
    if not admitted:
        cap = h.app.registry.turn_queue_cap()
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
    # `seq` in the response is the record's tail cursor at turn start, read before the turn
    # fires so a client that lost the response can resume from a known boundary. Two
    # concurrent callers may see the same seq; the lock serializes what follows.
    seq_at_start = tail_seq(Path(manifest.record_root))
    # The next turn_index is computed inside the per-session lock, via `resume_event_builder`,
    # so two concurrent POST /turn calls see distinct tail states.
    from substrate_boundary import UserMessage as SessionUserMessage

    def _build(_manifest: Any, record_root_locked: Path) -> Any:
        refuse_turn_while_stopping(h.app)
        # Read the registry's in-memory counter; scanning the record for the tail
        # UserMessage.turn_index would cost a full read.
        next_turn_index = cast(SessionRegistry, h.app.registry).next_turn_index(session_id)
        # TURN_ACCEPTED: the turn is handed to the kernel, under the session's lock.
        TRACE.emit(
            Signal.TURN_ACCEPTED,
            {
                "session_id": session_id,
                "turn_index": next_turn_index,
                "attachments": len(attachments),
                "by_reference": by_reference,
            },
        )
        # When the caller passed `context`, prefix a slice of this session's record (seq range
        # and kinds) to assembled_prompt, using delegate's extractor, which caps at 8 KiB with
        # event-boundary drops. An empty slice leaves assembled_prompt empty. per_turn goes
        # into the prompt once, from the model's prompt builder.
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
            updated_manifest, root_after = h.app.registry.turn_sync(
                session_id, resume_event_builder=_build
            )
        except (DaemonStopping, SessionEndedMidTurn) as refusal:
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
        # Return the record's tail seq so the caller can page /events from there.
        final_seq = tail_seq(root_after)
        h.json(
            {
                "seq": seq_at_start,
                "status": updated_manifest.status,
                "final_seq": final_seq,
                "record": str(root_after),
            }
        )
    finally:
        h.app.registry.dequeue_turn(session_id)


def session_mcp(h: Exchange, session_id: str) -> None:
    """POST /api/session/<id>/mcp, the MCP endpoint a harness driver calls (streamable HTTP,
    JSON responses). Each JSON-RPC message goes to the registry's `channels.handle_jsonrpc`; a
    `tools/call` waits while the session's running model step runs the tool and records it. A
    notification gets 202 and no body."""
    if h.app.registry is None or h.app.registry.get(session_id) is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        message = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    reply = h.app.registry.channels.handle_jsonrpc(session_id, message)
    if reply is None:
        h.send(202, b"", "application/json")
        return
    h.json(reply)
