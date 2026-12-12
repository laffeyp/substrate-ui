# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the watch, GET `/files/watch`, streams today; see `tests/_file_routes.py`."""

from __future__ import annotations

import http.client
import json
import shutil
from collections.abc import Callable
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


import server
from signals_gen import (
    Signal,
)
from _serving import call, serving
from fixtures.workspace_builder import (
    CHANGED_FILE,
    build_plain_workspace,
)

from _file_routes import (
    FILES,
    Daemon,
    traced_events,
    trace_mark,
    traced_refusals,
    open_session,
    wait_for,
)


# --------------------------------------------------------------- the watch


def _open_watch(
    base: str, sid: str, timeout: float = 15.0
) -> tuple[http.client.HTTPConnection, Any]:
    url = urlparse(base)
    conn = http.client.HTTPConnection(url.hostname, url.port, timeout=timeout)
    conn.request("GET", f"/api/session/{sid}/files/watch")
    return conn, conn.getresponse()


def _close_watch(conn: http.client.HTTPConnection, resp: Any) -> None:
    """Close the response and the connection: the server sees the hang-up only when the socket is
    gone."""
    resp.close()
    conn.close()


def _read_ready(resp: Any) -> dict[str, Any]:
    assert resp.readline() == b"event: ready\n"
    line = resp.readline()
    assert line.startswith(b"data: ")
    assert resp.readline() == b"\n"
    return json.loads(line[len(b"data: ") :])  # type: ignore[no-any-return]


def _read_changes(
    resp: Any, until: Callable[[list[dict[str, str]]], bool]
) -> list[list[dict[str, str]]]:
    """The `changes` of each data event, in order, until `until` holds of everything read; comments
    skipped."""
    events: list[list[dict[str, str]]] = []
    while not until([c for ev in events for c in ev]):
        line = resp.readline()
        assert line != b"", "the stream ended"
        if line.startswith(b"data: "):
            events.append(json.loads(line[len(b"data: ") :])["changes"])
            assert resp.readline() == b"\n"
    return events


def test_the_watch_streams_ready_then_the_changes_found_every_half_second(daemon: Daemon) -> None:
    mark = trace_mark()
    conn, resp = _open_watch(daemon.base, daemon.sid)
    try:
        assert resp.status == 200
        assert resp.getheader("Content-Type") == "text/event-stream"
        assert resp.getheader("Cache-Control") == "no-cache"
        assert resp.getheader("X-Accel-Buffering") == "no"
        # Every file the walk reaches counts: the ignored three and the link too, `.git` not.
        assert _read_ready(resp) == {"files": 12, "truncated": False}
        ws, outside = daemon.ws, daemon.ws.parent / "outside"
        # What the watch leaves out first, then what it reports, last `src/app.py`: a poll sees the
        # leftovers in no later event than the last change, so the events read up to it show whether
        # it reported them.
        (ws / ".git" / "note").write_text("git's own\n")
        (ws / ".substrate-write-x").write_text("the server's own temporary file\n")
        # Each change lands whole (written outside, then renamed in), so no poll sees half of one.
        for name, text, target in (
            ("log", "an ignored file is watched\n", "debug.log"),
            ("new", "new\n", "new.md"),
            ("app", "def main():\n    return 22222\n", CHANGED_FILE),
        ):
            (outside / name).write_text(text)
            (outside / name).rename(ws / target)
        (ws / "README.md").unlink()
        # The last, in the folder the walk reads first: a poll that reports it read the folder after
        # every change above, so the events read up to it hold everything the watch reports of them.
        (outside / "last").write_text("last\n")
        (outside / "last").rename(ws / "zz_last.txt")
        events = _read_changes(resp, lambda seen: any(c["path"] == "zz_last.txt" for c in seen))
    finally:
        _close_watch(conn, resp)
    flat = [c for ev in events for c in ev]
    assert sorted((c["path"], c["change"]) for c in flat) == [
        ("README.md", "deleted"),
        ("debug.log", "modified"),
        ("new.md", "created"),
        (CHANGED_FILE, "modified"),
        ("zz_last.txt", "created"),
    ]
    for ev in events:
        assert ev == sorted(ev, key=lambda c: (c["path"], c["change"])), (
            "each event is sorted by path"
        )
    opened = traced_events(mark, daemon.sid, Signal.FILES_WATCH_OPENED)
    assert opened == [(Signal.FILES_WATCH_OPENED, {"files": 12, "truncated": False})]
    # A hang-up ends the stream within a poll; FILES_WATCH_CLOSED counts the events it sent.
    wait_for(
        lambda: bool(traced_events(mark, daemon.sid, Signal.FILES_WATCH_CLOSED)),
        "the watch closed",
    )
    assert traced_events(mark, daemon.sid, Signal.FILES_WATCH_CLOSED) == [
        (Signal.FILES_WATCH_CLOSED, {"change_events": len(events)})
    ]


def test_the_watch_walk_stops_at_20000_files_and_says_so(app: server.App, tmp_path: Path) -> None:
    many = tmp_path / "many"
    many.mkdir()
    for n in range(20_001):
        (many / f"f{n:05d}").touch()
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = open_session(base, many, make_repository=False)
        mark = trace_mark()
        conn, resp = _open_watch(base, sid, timeout=30.0)
        try:
            assert resp.status == 200
            assert _read_ready(resp) == {"files": 20_000, "truncated": True}
        finally:
            _close_watch(conn, resp)
        wait_for(lambda: bool(traced_events(mark, sid, Signal.FILES_WATCH_CLOSED)), "closed")
    assert traced_events(mark, sid, Signal.FILES_WATCH_OPENED) == [
        (Signal.FILES_WATCH_OPENED, {"files": 20_000, "truncated": True})
    ]


def test_the_watch_of_a_session_without_its_folder_is_a_404_before_any_stream(
    app: server.App, tmp_path: Path
) -> None:
    ws = build_plain_workspace(tmp_path / "gone")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = open_session(base, ws, make_repository=False)
        shutil.rmtree(ws)
        mark = trace_mark()
        assert call("GET", f"{base}/api/session/{sid}/files/watch") == (
            404,
            {"error": f"the workspace {str(ws)!r} does not exist"},
        )
        assert call("GET", f"{base}/api/session/s_nope/files/watch") == (
            404,
            {"error": "unknown session 's_nope'"},
        )
    assert traced_refusals(mark) == [(FILES, 404), (FILES, 404)]
    assert traced_events(mark, sid, Signal.FILES_WATCH_OPENED) == []
