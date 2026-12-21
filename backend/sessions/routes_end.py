# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Ending a session, and interrupting the turn it is running."""

from __future__ import annotations

from pathlib import Path
from urllib.parse import parse_qs, urlparse

from msgspec import Struct
from signals_gen import (
    InterruptAnsweredScope,
    InterruptAnsweredTier,
    SessionEndedOutcome,
    Signal,
)

from backend.exchange import Exchange
from backend.sessions.lifecycle import FRESH_SESSION_NEVER_OPENED, SESSION_ENDED_MID_TURN
from backend.trace import TRACE
from topologies.session.session_inputs.cancel_wait import cancel_and_wait
from topologies.session.session_management.ending import EndKind, EndResult

_MAX_WAIT_MS = 30_000


def _end_answer(result: EndResult) -> dict[str, object]:
    answer: dict[str, object] = {
        "seq": result.seq,
        "status": result.status,
        "final_seq": result.final_seq,
        "record": result.record,
    }
    if result.kind == EndKind.FRESH:
        answer["reason"] = FRESH_SESSION_NEVER_OPENED
    return answer


def session_end(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    if sessions.catalog.get(session_id) is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        named = exchange.read_json_body().get("source")
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    source = named if isinstance(named, str) and named else "user_end"
    try:
        result = sessions.ending.end_with_descendants(session_id, source)
    except Exception as exc:  # noqa: BLE001 — any fault of an end is a 500 that names its type
        exchange.fault(exc)
        return
    TRACE.emit(
        Signal.SESSION_ENDED,
        {
            "session_id": session_id,
            "outcome": SessionEndedOutcome(result.kind.value),
            "seq": result.final_seq,
        },
    )
    if result.kind == EndKind.ENDED_MID_TURN:
        exchange.json({"status": result.status, "error": SESSION_ENDED_MID_TURN}, 410)
        return
    if result.kind == EndKind.TORN:
        exchange.record_torn(result.detail)
        return
    exchange.json(_end_answer(result))


class _Interrupt(Struct, frozen=True):
    max_wait_ms: int
    tier: InterruptAnsweredTier
    record_root: str

    @property
    def scope(self) -> InterruptAnsweredScope:
        return (
            InterruptAnsweredScope.DESCENT if self.record_root else InterruptAnsweredScope.SESSION
        )


def _asked_interrupt(query: dict[str, list[str]]) -> _Interrupt:
    asked_wait = query.get("max_wait_ms", ["3000"])[0]
    try:
        max_wait_ms = max(0, min(_MAX_WAIT_MS, int(asked_wait)))
    except ValueError as exc:
        raise ValueError(f"max_wait_ms must be an integer, got {asked_wait!r}") from exc
    tier = query.get("tier", ["hard"])[0]
    if tier not in list(InterruptAnsweredTier):
        raise ValueError(f"tier must be 'soft' or 'hard', got {tier!r}")
    record_root = query.get("record_root", [""])[0].strip()
    return _Interrupt(max_wait_ms, InterruptAnsweredTier(tier), record_root)


def session_interrupt(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    manifest = sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        asked = _asked_interrupt(parse_qs(urlparse(exchange.path).query))
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    outcome = cancel_and_wait(
        sessions.interrupter,
        session_id,
        asked.tier.value,
        Path(asked.record_root or manifest.record_root),
        asked.max_wait_ms / 1000.0,
        in_descent=bool(asked.record_root),
    )
    interrupted = outcome.reference is not None
    TRACE.emit(
        Signal.INTERRUPT_ANSWERED,
        {
            "session_id": session_id,
            "interrupted": interrupted,
            "landed": interrupted and outcome.landed,
            "tier": asked.tier,
            "scope": asked.scope,
        },
    )
    if not interrupted:
        exchange.json({"interrupted": False, "landed": False, "session_id": session_id})
        return
    exchange.json(
        {
            "interrupted": True,
            "landed": outcome.landed,
            "pending": outcome.pending,
            "tier": asked.tier,
            "signal": outcome.signal,
            "producer": outcome.reference,
            "session_id": session_id,
            "scope": asked.scope,
            "record_root": asked.record_root,
        }
    )
