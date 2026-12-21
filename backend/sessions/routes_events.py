# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's event stream, and a record's stream by its folder."""

from __future__ import annotations

import contextlib
import time
from pathlib import Path
from typing import Any

import msgspec
from substrate import RUN_FINALISED, attach, substrate_home

from backend.exchange import Exchange
from topologies.session.session_management import state_folders

_RECORD_POLL_S = 0.1
_SESSION_POLL_S = 0.2
_PING_S = 15.0


def _sequence(envelope: dict[str, Any]) -> int:
    return int(envelope.get("seq", -1))


def _is_end(envelope: dict[str, Any]) -> bool:
    return envelope.get("kind") == RUN_FINALISED


def _is_served(folder: Path) -> bool:
    roots = (state_folders.runs_dir(), substrate_home() / "sessions")
    return any(folder.is_relative_to(root.resolve()) for root in roots)


def _send_frame(exchange: Exchange, frame: bytes) -> None:
    exchange.wfile.write(frame)
    exchange.wfile.flush()


def record_events_by_path(exchange: Exchange, raw_path: str, since_seq: int) -> None:
    try:
        folder = Path(raw_path).resolve()
    except (OSError, RuntimeError) as exc:
        exchange.error(400, f"path could not be resolved: {exc}")
        return
    if not folder.is_dir():
        exchange.error(404, f"no record directory at {raw_path!r}")
        return
    if not _is_served(folder):
        exchange.error(403, f"path {raw_path!r} outside allowed record roots")
        return
    exchange.begin_stream()
    with contextlib.suppress(OSError):
        follower = attach(folder, resolve_blobs=True)
        finished = False
        while not finished:
            for envelope in follower.read_new():
                if _is_end(envelope) or _sequence(envelope) > since_seq:
                    _send_frame(exchange, b"data: " + msgspec.json.encode(envelope) + b"\n\n")
                finished = finished or _is_end(envelope)
            if not finished:
                time.sleep(_RECORD_POLL_S)


def _place_to_go_on_from(exchange: Exchange, since_seq: int) -> int:
    try:
        return max(since_seq, int(exchange.headers.get("Last-Event-ID", since_seq)))
    except ValueError:
        return since_seq


def _session_frame(envelope: dict[str, Any]) -> bytes:
    number = str(_sequence(envelope)).encode()
    return b"id: " + number + b"\ndata: " + msgspec.json.encode(envelope) + b"\n\n"


def session_events(exchange: Exchange, session_id: str, since_seq: int) -> None:
    manifest = exchange.app.sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    seen = _place_to_go_on_from(exchange, since_seq)
    exchange.begin_stream()
    with contextlib.suppress(OSError):
        follower = attach(Path(manifest.record_root), resolve_blobs=True)
        last_write = time.monotonic()
        while True:
            unseen = [envelope for envelope in follower.read_new() if _sequence(envelope) > seen]
            for envelope in unseen:
                _send_frame(exchange, _session_frame(envelope))
                last_write = time.monotonic()
            if unseen and _is_end(unseen[-1]):
                _send_frame(exchange, b"event: end\ndata: end\n\n")
                return
            if time.monotonic() - last_write >= _PING_S:
                _send_frame(exchange, b": ping\n\n")
                last_write = time.monotonic()
            time.sleep(_SESSION_POLL_S)
