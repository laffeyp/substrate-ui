# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the watch of a workspace reports changes, and notices that its reader is gone, on a
connection whose descriptors are numbered above 1100. The test opens 1,150 descriptors first."""

from __future__ import annotations

from pathlib import Path

import server
from signals_gen import Signal
from support.file_routes import open_session, traced_events, wait_for
from support.server_trace import trace_mark
from support.serving import serving
from support.watch_stream import open_watch, read_changes, read_ready


def test_a_watch_stream_on_a_socket_numbered_above_1100_reports_changes_and_ends_on_hangup(
    app: server.App, descriptor_bound: int, watched: list[int], tmp_path: Path
) -> None:
    workspace = tmp_path / "ws"
    workspace.mkdir()
    (workspace / "a.txt").write_text("a\n")
    with serving(app) as base:
        session_id = open_session(base, workspace)
        mark = trace_mark()
        with open_watch(base, session_id) as answer:
            assert answer.fileno() > descriptor_bound
            assert answer.status == 200
            read_ready(answer)
            (workspace / "b.txt").write_text("b\n")
            events = read_changes(
                answer, lambda seen: any(change["path"] == "b.txt" for change in seen)
            )
        changes = [change for event in events for change in event]
        assert {"path": "b.txt", "change": "created"} in changes
        wait_for(
            lambda: bool(traced_events(mark, session_id, Signal.FILES_WATCH_CLOSED)),
            "the watch noticing the client hung up",
            15.0,
        )
    assert watched
    assert min(watched) > descriptor_bound
