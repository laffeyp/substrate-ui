# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's event stream, and a record's stream by its folder."""

from __future__ import annotations

import time
from pathlib import Path

import msgspec
from substrate import RUN_FINALISED, attach, substrate_home

from backend.exchange import Exchange
from topologies.session.session_management import state_folders


def record_events_by_path(h: Exchange, raw_path: str, since_seq: int) -> None:
    from pathlib import Path as _Path

    try:
        resolved = _Path(raw_path).resolve()
    except (OSError, RuntimeError) as exc:
        h.error(400, f"path could not be resolved: {exc}")
        return
    if not resolved.exists() or not resolved.is_dir():
        h.error(404, f"no record directory at {raw_path!r}")
        return
    allowed_roots = [
        state_folders.runs_dir().resolve(),
        (substrate_home() / "sessions").resolve(),
    ]
    ok = False
    for root in allowed_roots:
        try:
            resolved.relative_to(root)
            ok = True
            break
        except ValueError:
            continue
    if not ok:
        h.error(403, f"path {raw_path!r} outside allowed record roots")
        return
    h.begin_stream()
    try:
        follower = attach(resolved, resolve_blobs=True)
        finalised = False
        while not finalised:
            for env in follower.read_new():
                seq = int(env.get("seq", -1))
                is_final = env.get("kind") == RUN_FINALISED
                if is_final:
                    finalised = True
                if seq <= since_seq and not is_final:
                    continue
                frame = b"data: " + msgspec.json.encode(env) + b"\n\n"
                h.wfile.write(frame)
                h.wfile.flush()
            if finalised:
                break
            time.sleep(0.1)
    except (OSError, BrokenPipeError):
        return


def session_events(h: Exchange, session_id: str, since_seq: int) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    record_root = Path(manifest.record_root)
    last_event_id = h.headers.get("Last-Event-ID")
    if last_event_id is not None:
        try:
            since_seq = max(since_seq, int(last_event_id))
        except ValueError:
            pass
    h.begin_stream()
    try:
        follower = attach(record_root, resolve_blobs=True)
        last_write = time.monotonic()
        while True:
            batch = follower.read_new()
            for env in batch:
                seq = int(env.get("seq", -1))
                if seq <= since_seq:
                    continue
                frame = (
                    b"id: " + str(seq).encode() + b"\ndata: " + msgspec.json.encode(env) + b"\n\n"
                )
                h.wfile.write(frame)
                h.wfile.flush()
                last_write = time.monotonic()
            last = batch[-1] if batch else None
            if (
                last is not None
                and last.get("kind") == RUN_FINALISED
                and int(last.get("seq", -1)) > since_seq
            ):
                h.wfile.write(b"event: end\ndata: end\n\n")
                h.wfile.flush()
                break
            if time.monotonic() - last_write >= 15.0:
                h.wfile.write(b": ping\n\n")
                h.wfile.flush()
                last_write = time.monotonic()
            time.sleep(0.2)
    except (BrokenPipeError, ConnectionResetError, OSError):
        return
