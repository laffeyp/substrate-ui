# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's event stream, and a record's stream by its folder."""

from __future__ import annotations

import time
from pathlib import Path

import msgspec
from substrate_boundary import api

from daemon import paths
from daemon.exchange import Exchange


def _record_events_by_path(h: Exchange, raw_path: str, since_seq: int) -> None:
    """SSE stream of the record at a filesystem path, for descent into a delegate child.

    A delegate writes its child record at `<delegation_root>/delegate-runs/d<depth>-c<n>/record`
    and the parent's ToolResult carries that path as `payload.child_root`. The path must
    resolve to a directory under `runs_dir()` or `<substrate home>/sessions`: 400 if it does
    not resolve, 404 if it is not a directory, 403 if it lies elsewhere.
    """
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
        paths.runs_dir().resolve(),
        (api.substrate_home() / "sessions").resolve(),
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
        # resolve_blobs=True makes the kernel redeem blob Claim Checks.
        follower = api.attach(resolved, resolve_blobs=True)
        finalised = False
        while not finalised:
            for env in follower.read_new():
                seq = int(env.get("seq", -1))
                is_final = env.get("kind") == api.RUN_FINALISED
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


def _session_events(h: Exchange, session_id: str, since_seq: int) -> None:
    """GET /api/session/<id>/events?since_seq=N: SSE stream of the session's record.

    Each envelope arrives as `data: <json>\\n\\n`. The stream stays open across turn pauses
    and closes, after an `end` event, when the record's last frame is a `substrate.RunFinalised`
    past the cursor or when the client disconnects (a broken pipe ends the loop). `since_seq`
    (default -1, the whole record) lets a reconnecting client resume from a cursor.

    Runs in the thread ThreadingHTTPServer dispatched for the GET, polling the record with
    `api.attach(record_root).read_new()`.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    record_root = Path(manifest.record_root)
    # Resume by SSE event id: each frame below is stamped `id: <seq>`. A browser EventSource's
    # own auto-retry replays the last id as the `Last-Event-ID` header (WHATWG SSE). The
    # controller's reconnect builds a fresh EventSource, which cannot set one, so it sends the
    # cursor as the `since_seq` query parameter. Honour whichever is further along. A malformed
    # header leaves `since_seq` as given; the controller's `seenSeqs` drops any seq that still
    # slips through.
    last_event_id = h.headers.get("Last-Event-ID")
    if last_event_id is not None:
        try:
            since_seq = max(since_seq, int(last_event_id))
        except ValueError:
            pass
    # SSE headers: text/event-stream, no cache, `Connection: close`.
    h.begin_stream()
    try:
        follower = api.attach(record_root, resolve_blobs=True)
        # Emit the backlog past since_seq, then poll for growth. The follower keeps its own
        # segment cursors, so no frame repeats across a segment roll.
        last_write = time.monotonic()
        while True:
            batch = follower.read_new()
            for env in batch:
                seq = int(env.get("seq", -1))
                if seq <= since_seq:
                    continue
                # `id: <seq>` precedes the data line so a resuming EventSource echoes it as
                # Last-Event-ID.
                frame = (
                    b"id: " + str(seq).encode() + b"\ndata: " + msgspec.json.encode(env) + b"\n\n"
                )
                h.wfile.write(frame)
                h.wfile.flush()
                last_write = time.monotonic()
            # The stream ends when the record's last frame is a RunFinalised past the client's
            # cursor. An ended session resumes (turn_sync flips ended to parked on the same
            # record), so a record holds one RunFinalised per earlier end; closing at the first
            # would cut a reattaching client off from every later turn. A RunFinalised at or
            # before since_seq is history: a client reattaching past it to follow a resumed
            # turn stays open, with the 15 s keep-alive, until it hangs up. The `end` event
            # tells the client the close is final, so its EventSource does not reconnect.
            last = batch[-1] if batch else None
            if (
                last is not None
                and last.get("kind") == api.RUN_FINALISED
                and int(last.get("seq", -1)) > since_seq
            ):
                h.wfile.write(b"event: end\ndata: end\n\n")
                h.wfile.flush()
                break
            # An SSE comment (`: ...`) every 15 s while idle keeps a reverse proxy's idle
            # timeout from killing the connection; EventSource clients ignore it.
            if time.monotonic() - last_write >= 15.0:
                h.wfile.write(b": ping\n\n")
                h.wfile.flush()
                last_write = time.monotonic()
            time.sleep(0.2)
    except (BrokenPipeError, ConnectionResetError, OSError):
        # The client hung up mid-stream.
        return
