# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 214c — GET /api/session/<id>/events streams SSE frames.

The endpoint holds the connection open and writes `data: <json>\\n\\n` per
envelope on the record's growing tail. Closes on client disconnect or on a
`substrate.RunFinalised` past `since_seq` (since 2026-09-29: a RunFinalised at or
before the cursor keeps the stream open, so a resumed ended session streams on). Filters by
`since_seq` so a reconnecting client resumes without re-reading the whole record.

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
    frames: list[dict] = []
    resp = urlopen(url, timeout=idle_timeout)
    if opened is not None:
        opened.set()
    buf = b""
    try:
        while len(frames) < max_frames:
            try:
                chunk = resp.read1(65536)
            except (TimeoutError, socket.timeout):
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
    sid = _create(base, tmp_path / "wsp")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"})
    frames = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq=-1",
        max_frames=200,
        idle_timeout=2.0,
    )
    assert_event(frames, "substrate.RunStarted")
    assert_event(frames, "UserMessage", text="hello", turn_index=0)
    assert_event(frames, "ModelReply", turn_index=0, stop_reason="end_turn")
    assert_event(frames, "Returned", reason="replied")


def test_sse_since_seq_filters_backlog(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "prior"})
    all_frames = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq=-1",
        max_frames=200,
        idle_timeout=2.0,
    )
    assert all_frames, "expected at least the RunStarted envelope"
    max_seen_seq = max(int(f["seq"]) for f in all_frames)
    cutoff = max_seen_seq // 2

    filtered = _read_sse_frames(
        base + f"/api/session/{sid}/events?since_seq={cutoff}",
        max_frames=30,
        idle_timeout=2.0,
    )
    assert all(int(f["seq"]) > cutoff for f in filtered)
    assert filtered


def test_sse_streams_new_events_as_a_turn_lands(app: server.App, base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    _post_json(base + f"/api/session/{sid}/turn", {"text": "warmup"})
    manifest = app.sessions.catalog.get(sid)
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
    assert opened.wait(5), "SSE reader never connected"
    _post_json(base + f"/api/session/{sid}/turn", {"text": "streamed turn"})
    reader_thread.join(timeout=15)
    assert not reader_error, f"reader failed: {reader_error[0]!r}"
    assert_event(collected, "UserMessage", text="streamed turn")
    assert_no_event(collected, "UserMessage", text="warmup")


def test_sse_unknown_session_returns_404(base: str) -> None:
    status, body = call("GET", base + "/api/session/s_nonexistent/events", timeout=5)
    assert status == 404
    assert "unknown session_id" in body["error"]


def _stream_text(url: str, until: bytes, timeout: float = 10.0) -> tuple[bytes, bool]:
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
    sid = _create(base, tmp_path / "wsp", name="ended-once")
    assert _post_json(base + f"/api/session/{sid}/turn", {"text": "only"})[0] == 200
    assert _post_json(base + f"/api/session/{sid}/end", {"source": "user_end"})[0] == 200

    raw, closed = _stream_text(base + f"/api/session/{sid}/events?since_seq=-1", b"\x00never")
    assert closed
    assert raw.rstrip().endswith(b"event: end\ndata: end")
