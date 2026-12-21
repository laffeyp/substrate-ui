# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn: the message posted to a session, its refusals, and the MCP calls a session makes."""

from __future__ import annotations

import re
from functools import partial
from pathlib import Path
from typing import Any

from msgspec import Struct
from signals_gen import Signal

from backend.exchange import Exchange
from backend.sessions.lifecycle import SESSION_DELETED, SESSION_ENDED_MID_TURN
from backend.trace import TRACE
from topologies.session.child_session_delegation.delegate_tool import prefix_context_slice
from topologies.session.events import Attachment, UserMessage
from topologies.session.exceptions import StoppingError
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.session_inputs.attachments import resolve_attachments
from topologies.session.session_management.session_catalog.manifest import (
    SessionManifest,
    SessionStatus,
)
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_records.record_tail import tail_seq
from topologies.session.turn_execution.exceptions import (
    SessionEndedMidTurnError,
    TornRecordOnResumeError,
)

_SKILL_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}")


class _AskedTurn(Struct, frozen=True):
    text: str
    context: dict[str, Any] | None
    slash_source: str
    attachments: tuple[Attachment, ...]
    by_reference: int


def _asked_text(body: dict[str, Any]) -> str:
    text = str(body.get("text") or "")
    if not text:
        raise ValueError("POST /api/session/<id>/turn requires body {'text': '...'}")
    return text


def _list_of[Kind](kind: type[Kind], values: object) -> list[Kind] | None:
    if isinstance(values, list) and all(isinstance(value, kind) for value in values):
        return values
    return None


def _asked_context(body: dict[str, Any]) -> dict[str, Any] | None:
    context = body.get("context")
    if context is None:
        return None
    if not isinstance(context, dict):
        raise ValueError("context must be an object or absent")
    sequence_range = _list_of(int, context.get("parent_seq_range"))
    if sequence_range is None or len(sequence_range) != 2:
        raise ValueError("context.parent_seq_range must be [lo, hi] with two integers")
    kinds = _list_of(str, context.get("kinds", []))
    if kinds is None:
        raise ValueError("context.kinds must be a list of strings")
    return {"parent_seq_range": tuple(sequence_range), "kinds": tuple(kinds)}


def _skill_source(skill: object) -> str:
    if not isinstance(skill, str) or not skill:
        raise ValueError("skill must be a non-empty string or absent")
    if not _SKILL_NAME.fullmatch(skill):
        raise ValueError(f"skill name {skill!r} must be letters, digits, '-' or '_'")
    return f"skill:{skill}"


def _check_driver_command(driver_name: str, text: str) -> None:
    driver = KNOWN_CLI_ADAPTERS.get(driver_name)
    if driver is None or not driver.slash_commands:
        raise ValueError(f"This driver has no slash commands ({driver_name}).")
    if not text.startswith("/"):
        raise ValueError("a driver command starts with /")


def _asked_source(body: dict[str, Any], driver_name: str, text: str) -> str:
    source = "daemon" if body.get("skill") is None else _skill_source(body["skill"])
    if not body.get("driver_command"):
        return source
    _check_driver_command(driver_name, text)
    return "driver"


def _asked_attachments(
    body: dict[str, Any], manifest: SessionManifest
) -> tuple[tuple[Attachment, ...], int]:
    workspace, record_root = Path(manifest.workspace), Path(manifest.record_root)
    try:
        return resolve_attachments(body.get("attachments"), workspace, record_root)
    except OSError as exc:
        raise ValueError(str(exc)) from exc


def _asked_turn(body: dict[str, Any], manifest: SessionManifest) -> _AskedTurn:
    text = _asked_text(body)
    context = _asked_context(body)
    slash_source = _asked_source(body, manifest.driver, text)
    attachments, by_reference = _asked_attachments(body, manifest)
    return _AskedTurn(text, context, slash_source, attachments, by_reference)


def _assembled_prompt(asked: _AskedTurn, record_root: Path) -> str:
    if asked.context is None or not record_root.exists():
        return ""
    sliced = prefix_context_slice(record_root, asked.text, asked.context)
    return sliced if sliced != asked.text else ""


def _turn_message(
    sessions: Sessions,
    session_id: str,
    asked: _AskedTurn,
    _manifest: SessionManifest,
    record_root: Path,
) -> UserMessage:
    turn_index = sessions.turn_queue.next_turn_index(session_id)
    TRACE.emit(
        Signal.TURN_ACCEPTED,
        {
            "session_id": session_id,
            "turn_index": turn_index,
            "attachments": len(asked.attachments),
            "by_reference": asked.by_reference,
        },
    )
    return UserMessage(
        text=asked.text,
        turn_index=turn_index,
        assembled_prompt=_assembled_prompt(asked, record_root),
        slash_source=asked.slash_source,
        attachments=asked.attachments,
    )


def answer_turn_refusal(
    exchange: Exchange, refusal: StoppingError | SessionEndedMidTurnError
) -> None:
    if isinstance(refusal, StoppingError):
        exchange.error(503, str(refusal))
        return
    exchange.json(
        {"ok": False, "status": SessionStatus.ENDED, "error": SESSION_ENDED_MID_TURN}, 410
    )


def _queue_full(sessions: Sessions, position: int) -> dict[str, object]:
    return {
        "ok": False,
        "error": "session queue full",
        "queue_position": position,
        "queue_cap": sessions.turn_queue.turn_queue_cap(),
    }


def session_turn(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    manifest = sessions.catalog.get(session_id)
    if manifest is None and sessions.catalog.has_session_dir(session_id):
        exchange.json({"ok": False, "status": SessionStatus.ENDED, "error": SESSION_DELETED}, 410)
        return
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        asked = _asked_turn(exchange.read_json_body(), manifest)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    admitted, position = sessions.turn_queue.try_enqueue_turn(session_id)
    if not admitted:
        exchange.json(_queue_full(sessions, position), 429)
        return
    seq_at_start = tail_seq(Path(manifest.record_root))
    try:
        try:
            updated, record_root = sessions.dispatcher.turn_sync(
                session_id, resume_event_builder=partial(_turn_message, sessions, session_id, asked)
            )
        except (StoppingError, SessionEndedMidTurnError) as refusal:
            answer_turn_refusal(exchange, refusal)
            return
        except TornRecordOnResumeError as exc:
            exchange.record_torn(str(exc))
            return
        except Exception as exc:  # noqa: BLE001 — any other fault of a turn is a 500 that names its type
            exchange.fault(exc)
            return
        exchange.json(
            {
                "seq": seq_at_start,
                "status": updated.status,
                "final_seq": tail_seq(record_root),
                "record": str(record_root),
            }
        )
    finally:
        sessions.turn_queue.dequeue_turn(session_id)


def session_mcp(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    if sessions.catalog.get(session_id) is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        message = exchange.read_json_body()
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    reply = sessions.channels.handle_jsonrpc(session_id, message)
    if reply is None:
        exchange.send(202, b"", "application/json")
        return
    exchange.json(reply)
