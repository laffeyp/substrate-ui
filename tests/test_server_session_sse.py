# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 214c — GET /api/session/<id>/events streams SSE frames.

The endpoint holds the connection open and writes `data: <json>\\n\\n` per
envelope on the record's growing tail. Closes on client disconnect or on a
`substrate.RunFinalised` past `since_seq` (since 2026-09-29: a RunFinalised at or
before the cursor keeps the stream open, so a resumed ended session streams on). Filters by `since_seq` so a reconnecting client
resumes without re-reading the whole record.

Testing shape: the tests fire the SSE reader from a background thread against
a real running ThreadingHTTPServer, then either (a) let a POST /turn populate
the record and read the emitted SSE frames, or (b) prime the record first and
verify backlog replay.

"""

from __future__ import annotations

import json
import socket
import threading
from pathlib import Path
from urllib.request import urlopen

import pytest
from _serving import call, serving  # noqa: E402

# TECHNIQUE #38 — F-API-4 test primitives. `assert_event` / `assert_no_event`
# accept ANY iterable of envelope dicts (see substrate.testing._load), so the
# SSE reader's output plugs in directly without a synthetic record file.
from substrate_boundary import assert_event, assert_no_event  # noqa: E402

import server  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _post_json(url: str, body: dict, timeout: float = 30) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=timeout)
    return status, payload


def _create(base: str, workspace: Path, name: str | None = None) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "name": name, "workspace": str(workspace)},
    )
    return body["session_id"]


def _read_sse_frames(
    url: str, max_frames: int, idle_timeout: float = 2.0, opened: threading.Event | None = None
) -> list[dict]:
    """Read up to `max_frames` `data:` frames from an SSE stream and close.
    The SSE server holds the socket open past finalisation, so this reader
    stops when either (a) it collects `max_frames` frames, or (b) the server
    goes silent for `idle_timeout` seconds (the backlog is exhausted and
    nothing is streaming right now). Either way the client hangs up cleanly.
    """
    frames: list[dict] = []
    resp = urlopen(url, timeout=idle_timeout)
    if opened is not None:
        opened.set()  # the server holds the stream open from here
    buf = b""
    try:
        while len(frames) < max_frames:
            try:
                # `read1(N)` returns AT MOST N bytes but does not wait for the
                # full N — it returns whatever the underlying socket has
                # available in one system-call. `read(N)` waits for the full
                # N or connection close, which for an SSE stream means it
                # blocks past our idle timeout even when data is on the wire.
                chunk = resp.read1(65536)
            except (TimeoutError, socket.timeout):
                # Server went idle. Assume backlog exhausted.
                break
            if not chunk:
                break
            buf += chunk
            while b"\n\n" in buf:
                block, buf = buf.split(b"\n\n", 1)
                for line in block.splitlines():
                    if line.startswith(b"data: "):
                        raw = line[len(b"data: ") :]
                        try:
                            frames.append(json.loads(raw))
                        except json.JSONDecodeError:
                            pass
                    if len(frames) >= max_frames:
                        break
                if len(frames) >= max_frames:
                    break
    finally:
        try:
            resp.close()
        except (OSError, socket.error):
            pass
    return frames


def test_sse_streams_backlog_when_session_already_has_events(base: str, tmp_path: Path) -> None:
    """Prime the record with one turn; then open /events with since_seq=-1 (from
    start). The stream backlogs every envelope on the record before going idle.
    Verified through the F-API-4 primitive (TECHNIQUE #38): `assert_event` and
    `assert_no_event` operate on any envelope iterable, so the parsed SSE frame
    list plugs straight in — no synthetic-record intermediary.
    """
    sid = _create(base, tmp_path / "wsp")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"})
    frames = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq=-1",
        max_frames=200,  # Sprint 097: the default `session` bundle (sprint 054) adds frames; 30 cut off ModelReply
        idle_timeout=2.0,
    )
    # A session's first turn opens the record with `Runtime.run`, so the backlog starts at
    # substrate.RunStarted (sprint 217a; test_session_registry_first_turn_uses_run.py).
    assert_event(frames, "substrate.RunStarted")
    assert_event(frames, "UserMessage", text="hello", turn_index=0)
    assert_event(frames, "ModelReply", turn_index=0, stop_reason="end_turn")
    assert_event(frames, "Returned", reason="replied")


def test_sse_since_seq_filters_backlog(base: str, tmp_path: Path) -> None:
    """`since_seq=N` skips every envelope with seq <= N. A caller that already
    read up to seq 5 opens with since_seq=5 and sees only seq > 5.
    """
    sid = _create(base, tmp_path / "wsp")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "prior"})
    all_frames = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq=-1",
        max_frames=200,  # Sprint 097: the default `session` bundle (sprint 054) adds frames; 30 cut off ModelReply
        idle_timeout=2.0,
    )
    assert all_frames, "expected at least the RunStarted envelope"
    max_seen_seq = max(int(f["seq"]) for f in all_frames)
    cutoff = max_seen_seq // 2  # midpoint of what's on the record

    filtered = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq={cutoff}",
        max_frames=30,
        idle_timeout=2.0,
    )
    # Every filtered frame carries a seq strictly above the cutoff.
    assert all(int(f["seq"]) > cutoff for f in filtered)
    # The filtered stream also stayed non-empty — a since_seq at the midpoint
    # of a turn's envelopes must still stream the tail.
    assert filtered


def test_sse_streams_new_events_as_a_turn_lands(app: server.App, base: str, tmp_path: Path) -> None:
    """Fire the SSE reader BEFORE the turn lands. Frames arrive as the record
    grows. Uses since_seq=<current_max> so backlog doesn't dominate.
    """
    sid = _create(base, tmp_path / "wsp")
    # Prime the record with one turn so the record has a substrate.RunStarted
    # envelope AND we know the current tail seq.
    _post_json(base + f"/api/session/{sid}/turn", {"text": "warmup"})
    manifest = app.registry.get(sid)
    from substrate_boundary import api as substrate_api

    envs = list(substrate_api.read_record(Path(manifest.record_root)))
    tail_seq = max(int(e["seq"]) for e in envs)

    collected: list[dict] = []
    reader_error: list[BaseException] = []
    opened = threading.Event()

    def _reader() -> None:
        try:
            frames = _read_sse_frames(
                base + f"/api/session/{sid}/events?since_seq={tail_seq}",
                max_frames=15,
                idle_timeout=3.0,
                opened=opened,
            )
            collected.extend(frames)
        except BaseException as exc:  # noqa: BLE001
            reader_error.append(exc)

    reader_thread = threading.Thread(target=_reader, daemon=True)
    reader_thread.start()
    # The stream is open before the turn posts, so its envelopes arrive live (lens audit F437:
    # a 0.5 s sleep stood in for this).
    assert opened.wait(5), "SSE reader never connected"
    # Fire a new turn; the reader picks up the fresh envelopes as they land.
    _post_json(base + f"/api/session/{sid}/turn", {"text": "streamed turn"})
    reader_thread.join(timeout=15)
    assert not reader_error, f"reader failed: {reader_error[0]!r}"
    # The second turn's UserMessage streamed through — assert via F-API-4 primitive
    # (TECHNIQUE #38): the parsed frame list is an envelope iterable that
    # `assert_event` reads directly. A regression that dropped the fresh envelope
    # from the stream fails this specific assertion, not a lookalike.
    assert_event(collected, "UserMessage", text="streamed turn")
    # And the warmup turn's UserMessage did NOT re-appear — since_seq filtered it.
    assert_no_event(collected, "UserMessage", text="warmup")


def test_sse_unknown_session_returns_404(base: str) -> None:
    status, body = call("GET", base + "/api/session/s_nonexistent/events", timeout=5)
    assert status == 404
    assert "unknown session_id" in body["error"]


def _stream_text(url: str, until: bytes, timeout: float = 10.0) -> tuple[bytes, bool]:
    """Raw SSE bytes until `until` appears, the server closes (True), or `timeout` passes."""
    out = b""
    with urlopen(url, timeout=timeout) as resp:
        while until not in out:
            try:
                chunk = resp.read1(65536)
            except (TimeoutError, socket.timeout):
                return out, False
            if not chunk:
                return out, True
            out += chunk
    return out, False


def test_a_resumed_session_streams_past_its_earlier_ends(
    app: server.App, base: str, tmp_path: Path
) -> None:
    """A session ended twice and resumed (each end writes a RunFinalised) streams its whole record
    from the start, and stays open while the run is live. 2026-10-08: the stream closed at the first
    RunFinalised, so a reattached window saw nothing past the first end, and a reply arrived only
    when the next typed line reopened the stream."""
    sid = _create(base, tmp_path / "wsp", name="twice-ended")
    for text in ("first", "second"):
        assert _post_json(base + f"/api/session/{sid}/turn", {"text": text})[0] == 200
        assert _post_json(base + f"/api/session/{sid}/end", {"source": "user_end"})[0] == 200
    assert _post_json(base + f"/api/session/{sid}/turn", {"text": "third after two ends"})[0] == 200

    raw, closed = _stream_text(
        base + f"/api/session/{sid}/events?since_seq=-1", b"third after two ends"
    )
    assert b"third after two ends" in raw, raw[-400:]
    assert raw.count(b'"kind":"substrate.RunFinalised"') == 2
    assert not closed and b"event: end" not in raw


def test_an_ended_session_stream_ends_with_an_end_event(base: str, tmp_path: Path) -> None:
    """When the record's last frame is a RunFinalised, the server sends `end` and closes, so the
    browser's EventSource does not reconnect and ask again."""
    sid = _create(base, tmp_path / "wsp", name="ended-once")
    assert _post_json(base + f"/api/session/{sid}/turn", {"text": "only"})[0] == 200
    assert _post_json(base + f"/api/session/{sid}/end", {"source": "user_end"})[0] == 200

    raw, closed = _stream_text(base + f"/api/session/{sid}/events?since_seq=-1", b"\x00never")
    assert closed
    assert raw.rstrip().endswith(b"event: end\ndata: end")
