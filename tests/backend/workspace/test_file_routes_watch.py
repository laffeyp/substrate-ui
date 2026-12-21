# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the watch, GET `/files/watch`, streams today; see `tests/support/file_routes.py`."""

from __future__ import annotations

import shutil
from pathlib import Path

import server
from fixtures.workspace_builder import (
    CHANGED_FILE,
    build_plain_workspace,
)
from signals_gen import (
    Signal,
)
from support.file_routes import FILES, Daemon, open_session, traced_events, wait_for
from support.server_trace import trace_mark, traced_refusals
from support.serving import call, serving
from support.watch_stream import open_watch, read_changes, read_ready


def _change_files(workspace: Path, outside: Path) -> None:
    (workspace / ".git" / "note").write_text("git's own\n")
    (workspace / ".substrate-write-x").write_text("the server's own temporary file\n")
    for name, text, target in (
        ("log", "an ignored file is watched\n", "debug.log"),
        ("new", "new\n", "new.md"),
        ("app", "def main():\n    return 22222\n", CHANGED_FILE),
    ):
        (outside / name).write_text(text)
        (outside / name).rename(workspace / target)
    (workspace / "README.md").unlink()
    (outside / "last").write_text("last\n")
    (outside / "last").rename(workspace / "zz_last.txt")


def _place(change: dict[str, str]) -> tuple[str, str]:
    return change["path"], change["change"]


def test_the_watch_streams_ready_then_the_changes_found_every_half_second(daemon: Daemon) -> None:
    mark = trace_mark()
    with open_watch(daemon.base, daemon.sid) as answer:
        assert answer.status == 200
        assert answer.getheader("Content-Type") == "text/event-stream"
        assert answer.getheader("Cache-Control") == "no-cache"
        assert answer.getheader("X-Accel-Buffering") == "no"
        assert read_ready(answer) == {"files": 12, "truncated": False}
        _change_files(daemon.ws, daemon.ws.parent / "outside")
        events = read_changes(
            answer, lambda seen: any(change["path"] == "zz_last.txt" for change in seen)
        )
    assert sorted(_place(change) for event in events for change in event) == [
        ("README.md", "deleted"),
        ("debug.log", "modified"),
        ("new.md", "created"),
        (CHANGED_FILE, "modified"),
        ("zz_last.txt", "created"),
    ]
    for event in events:
        assert event == sorted(event, key=_place), "each event is sorted by path"
    opened = traced_events(mark, daemon.sid, Signal.FILES_WATCH_OPENED)
    assert opened == [(Signal.FILES_WATCH_OPENED, {"files": 12, "truncated": False})]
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
    with serving(app) as base:
        sid = open_session(base, many, make_repository=False)
        mark = trace_mark()
        with open_watch(base, sid, timeout=30.0) as answer:
            assert answer.status == 200
            assert read_ready(answer) == {"files": 20_000, "truncated": True}
        wait_for(lambda: bool(traced_events(mark, sid, Signal.FILES_WATCH_CLOSED)), "closed")
    assert traced_events(mark, sid, Signal.FILES_WATCH_OPENED) == [
        (Signal.FILES_WATCH_OPENED, {"files": 20_000, "truncated": True})
    ]


def test_the_watch_of_a_session_without_its_folder_is_a_404_before_any_stream(
    app: server.App, tmp_path: Path
) -> None:
    ws = build_plain_workspace(tmp_path / "gone")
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
