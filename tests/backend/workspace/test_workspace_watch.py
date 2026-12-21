# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the watch of a workspace: what it holds for each file, what it leaves out, and the files
it finds created, changed and deleted."""

from __future__ import annotations

import os
from pathlib import Path

import server
from support.file_routes import open_session
from support.serving import call, serving
from support.watch_stream import open_watch, read_changes, read_ready


def _workspace(root: Path) -> Path:
    (root / "src").mkdir(parents=True)
    (root / "src" / "a.py").write_text("x")
    (root / "b.txt").write_text("b")
    os.symlink(root.parent, root / "loop")
    (root / ".git" / "objects").mkdir(parents=True)
    (root / ".git" / "objects" / "ab").write_text("git's own")
    return root


def test_a_watch_gives_what_was_created_modified_and_deleted(
    app: server.App, tmp_path: Path
) -> None:
    root = _workspace(tmp_path / "ws")
    edited = tmp_path / "edited.py"
    edited.write_text("x = 2")
    with serving(app) as base:
        session_id = open_session(base, root, make_repository=False)
        with open_watch(base, session_id) as answer:
            assert read_ready(answer) == {"files": 3, "truncated": False}
            (root / ".git" / "objects" / "cd").write_text("git's own")
            edited.rename(root / "src" / "a.py")
            (root / "b.txt").unlink()
            (root / "src" / "c.py").touch()
            events = read_changes(answer, lambda seen: len(seen) == 3)
    changes = [change for event in events for change in event]
    assert sorted(changes, key=lambda change: change["path"]) == [
        {"path": "b.txt", "change": "deleted"},
        {"path": "src/a.py", "change": "modified"},
        {"path": "src/c.py", "change": "created"},
    ]


def test_the_watch_route_streams_ready_then_changes(app: server.App, tmp_path: Path) -> None:
    workspace = tmp_path / "ws"
    workspace.mkdir()
    (workspace / "a.txt").write_text("a")
    with serving(app) as base:
        session_id = open_session(base, workspace)
        with open_watch(base, session_id) as answer:
            assert answer.status == 200
            assert read_ready(answer) == {"files": 1, "truncated": False}
            (workspace / "new.md").touch()
            events = read_changes(answer, lambda seen: bool(seen))
        assert events == [[{"path": "new.md", "change": "created"}]]
        status, missing = call("GET", base + "/api/session/s_nope/files/watch")
        assert status == 404, missing
