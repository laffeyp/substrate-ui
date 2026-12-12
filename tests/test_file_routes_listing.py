# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/files`, `/files/list` and `/files/find` answer today; see `tests/_file_routes.py`."""

from __future__ import annotations

import os
import shutil
from pathlib import Path

import pytest

import server
from signals_gen import (
    Signal,
)
from _serving import call, serving
from fixtures.workspace_builder import (
    CHANGED_TEXT,
    COMMITTED,
    FIXED_MTIME,
    IGNORED,
    build_plain_workspace,
)

from _file_routes import (
    FILES,
    SESSION,
    Daemon,
    traced_events,
    trace_mark,
    trace_records,
    traced_refusals,
    open_session,
)


# ------------------------------------------------------------------ /files


def test_files_lists_a_folder_directories_first_links_as_links(daemon: Daemon) -> None:
    mark = trace_mark()
    status, root = daemon.get("files")
    assert status == 200
    assert root["dir"] == ""
    # Directories first, then the rest, each group by lower-cased name; the link is listed, not
    # followed; ignored files and folders are listed too (the walk-based routes hide them, this one
    # does not).
    assert [(e["name"], e["kind"]) for e in root["entries"]] == [
        (".git", "dir"),
        ("build", "dir"),
        ("data", "dir"),
        ("node_modules", "dir"),
        ("src", "dir"),
        (".gitignore", "file"),
        ("big_lines.txt", "file"),
        ("debug.log", "file"),
        ("latin.txt", "file"),
        ("link_out", "link"),
        ("README.md", "file"),
        ("utf16.txt", "file"),
    ]
    assert {e["modified"] for e in root["entries"]} == {FIXED_MTIME}
    # A folder's and a link's size is the filesystem's; a file's is its bytes.
    top = {**COMMITTED, **IGNORED}
    assert {e["name"]: e["size"] for e in root["entries"] if e["kind"] == "file"} == {
        name: len(data) for name, data in top.items() if "/" not in name
    }
    status, src = daemon.get("files?dir=src")
    assert status == 200
    assert (src["dir"], [(e["name"], e["kind"]) for e in src["entries"]]) == (
        "src",
        [("deep", "dir"), ("app.py", "file")],
    )
    assert src["entries"][1]["size"] == len(CHANGED_TEXT)
    status, deep = daemon.get("files?dir=src/deep/")
    assert (status, deep["dir"], [e["name"] for e in deep["entries"]]) == (
        200,
        "src/deep",
        ["nested"],
    )
    assert traced_events(mark, daemon.sid, Signal.FILES_LISTED) == [
        (Signal.FILES_LISTED, {"entries": 12}),
        (Signal.FILES_LISTED, {"entries": 2}),
        (Signal.FILES_LISTED, {"entries": 1}),
    ]


def test_files_refuses_what_is_not_a_folder_inside_the_workspace(daemon: Daemon) -> None:
    mark = trace_mark()
    cases = [
        ("files?dir=..", 400, "'..' resolves outside the workspace"),
        ("files?dir=/etc", 400, "not a path inside the workspace: '/etc'"),
        ("files?dir=a%00b", 400, "not a path inside the workspace: 'a\\x00b'"),
        ("files?dir=link_out", 400, "'link_out' resolves outside the workspace"),
        ("files?dir=README.md", 404, "'README.md' is not a directory"),
        ("files?dir=nope", 404, "'nope' is not a directory"),
    ]
    for query, code, message in cases:
        assert daemon.get(query) == (code, {"error": message}), query
    assert traced_refusals(mark) == [(FILES, code) for _, code, _ in cases]
    assert traced_events(mark, daemon.sid, Signal.FILES_LISTED) == []


def test_a_session_unknown_or_without_its_folder_has_no_files(
    app: server.App, tmp_path: Path
) -> None:
    ws = build_plain_workspace(tmp_path / "gone")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = open_session(base, ws, make_repository=False)
        mark = trace_mark()
        unknown = call("GET", base + "/api/session/s_nope/files")
        assert unknown == (404, {"error": "unknown session 's_nope'"})
        for rest in ("file?path=a.txt", "files/list", "files/find?q=a", "diff", "search?q=a"):
            assert call("GET", f"{base}/api/session/s_nope/{rest}")[0] == 404, rest
        assert call("PUT", base + "/api/session/s_nope/file?path=a.txt", {"text": "x"})[0] == 404
        assert call("POST", base + "/api/session/s_nope/search/replace", {"q": "a"})[0] == 404
        assert call("GET", base + "/api/session/s_nope/files/watch")[0] == 404
        assert call("GET", base + "/api/session/s_nope/lines?path=a.txt")[0] == 404
        assert call("GET", base + "/api/session/s_nope/bytes?path=a.txt")[0] == 404
        shutil.rmtree(ws)
        status, body = call("GET", f"{base}/api/session/{sid}/files")
        assert (status, body) == (404, {"error": f"the workspace {str(ws)!r} does not exist"})
        assert call("GET", f"{base}/api/session/{sid}/files/watch")[0] == 404
    # The files routes refuse under `files`; `/lines` and `/bytes` are in no area of the table, so
    # `session`.
    assert traced_refusals(mark) == [(FILES, 404)] * 9 + [(SESSION, 404)] * 2 + [(FILES, 404)] * 2


def test_a_folder_the_server_cannot_read_is_a_500_that_names_the_error(daemon: Daemon) -> None:
    if os.geteuid() == 0:
        pytest.skip("root reads every folder")
    locked = daemon.ws.resolve() / "locked"
    locked.mkdir()
    locked.chmod(0)
    mark = trace_mark()
    try:
        status, body = daemon.get("files?dir=locked")
    finally:
        locked.chmod(0o700)
    assert status == 500
    assert body == {"error": f"PermissionError: [Errno 13] Permission denied: {str(locked)!r}"}
    faults = [r["payload"] for r in trace_records(mark) if r["name"] == Signal.SERVER_FAULTED]
    assert faults == [{"area": FILES, "error_type": "PermissionError", "where": "workspace_list"}]
    assert traced_refusals(mark) == [(FILES, 500)]


# ------------------------------------------------------------ /files/list


def test_files_list_is_the_search_walk_without_the_ignored_and_the_skipped(daemon: Daemon) -> None:
    mark = trace_mark()
    expected = [
        ".gitignore",
        "README.md",
        "big_lines.txt",
        "data/pic.bin",
        "latin.txt",
        "src/app.py",
        "src/deep/nested/util.py",
        "utf16.txt",
    ]
    assert daemon.get("files/list") == (
        200,
        {"files": expected, "truncated": False, "unreadable": 0},
    )
    assert traced_events(mark, daemon.sid, Signal.FILES_LISTED_ALL) == [
        (Signal.FILES_LISTED_ALL, {"files": 8, "truncated": False, "unreadable": 0})
    ]


# ------------------------------------------------------------ /files/find


def test_files_find_matches_names_of_files_and_folders(daemon: Daemon) -> None:
    mark = trace_mark()
    none = {"files": [], "folders": [], "truncated": False, "unreadable": 0}
    assert daemon.get("files/find?q=util") == (
        200,
        {**none, "files": ["src/deep/nested/util.py"]},
    )
    assert daemon.get("files/find?q=DEEP") == (200, {**none, "folders": ["src/deep"]})
    assert daemon.get("files/find?q=ap&fuzzy=1") == (200, {**none, "files": ["src/app.py"]})
    assert daemon.get("files/find?q=n") == (
        200,
        {
            **none,
            "files": [".gitignore", "big_lines.txt", "data/pic.bin", "latin.txt"],
            "folders": ["src/deep/nested"],
        },
    )
    assert daemon.get("files/find?q=needle") == (200, none), "a name, not text"
    assert daemon.get("files/find?q=debug") == (200, none), "an ignored file is not found"
    assert daemon.get("files/find") == (200, none)
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILES_FOUND)] == [
        {
            "fuzzy": False,
            "name_length": 4,
            "files": 1,
            "folders": 0,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": False,
            "name_length": 4,
            "files": 0,
            "folders": 1,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": True,
            "name_length": 2,
            "files": 1,
            "folders": 0,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": False,
            "name_length": 1,
            "files": 4,
            "folders": 1,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": False,
            "name_length": 6,
            "files": 0,
            "folders": 0,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": False,
            "name_length": 5,
            "files": 0,
            "folders": 0,
            "truncated": False,
            "unreadable": 0,
        },
        {
            "fuzzy": False,
            "name_length": 0,
            "files": 0,
            "folders": 0,
            "truncated": False,
            "unreadable": 0,
        },
    ]
