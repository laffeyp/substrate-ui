# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What each file route and the watch answer today (sprint 652; connection refactor stage 1).

Stage 5 moves these routes to the service host and proves their answers unchanged. This file is that
proof's other half: it states each answer as `server.py` gives it now, errors included, so a moved route
that answers differently fails here. Nothing is asserted that the code does not do today; where today's
answer looks odd, the test says what it is and pins it all the same.

The routes: GET `/files`, `/file`, `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`, `/search`;
PUT `/file`; POST `/search` and `/search/replace`; and the watch, GET `/files/watch`, a Server-Sent Events
stream. Each is read over HTTP from a real `AppHTTPServer` against a workspace `tests/fixtures/
workspace_builder.py` writes: text, a file that is not UTF-8, a file with a NUL byte, a nested folder,
files an ignore file hides, a link out of the workspace, and a git repository with one change.

Beside each answer the test pins the server's trace for the route (FILES_LISTED, FILE_READ, ... and
API_REFUSED with its area and status), because the service host takes those over with the route. An
API_REFUSED `cause` is `function:line` of the refusing handler; it is left out, since the line moves
with any edit of `server.py` and the function is the one stage 5 deletes.
"""

from __future__ import annotations

import base64
import hashlib
import http.client
import json
import os
import re
import shutil
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pytest

import server
from daemon.trace import api_area
from signals_gen import (
    ApiRefusedArea,
    DiffReadBase,
    FileReadEncoding,
    FilesReplacePreparedScope,
    FileWrittenEncoding,
)
from _serving import call, serving
from fixtures.workspace_builder import (
    CHANGED_FILE,
    CHANGED_TEXT,
    COMMITTED,
    FIXED_MTIME,
    IGNORED,
    build_plain_workspace,
    build_repo_workspace,
    build_uncommitted_workspace,
    build_workspace_of_repositories,
)
from substrate_boundary import read_record

TRACE = Path(os.environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"
FILES = ApiRefusedArea.FILES
SESSION = ApiRefusedArea.SESSION
BAD_JSON = "POST body is not JSON: JSON is malformed: invalid character (byte 4)"


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------- the trace


def _mark() -> int:
    return len(TRACE.read_text().splitlines()) if TRACE.exists() else 0


def _records(mark: int) -> list[dict[str, Any]]:
    return [json.loads(x) for x in TRACE.read_text().splitlines()[mark:]]


def _events(mark: int, sid: str, *names: str) -> list[tuple[str, dict[str, Any]]]:
    """The named trace tags since `mark`, each with its payload less `session_id`, which must be `sid`."""
    out: list[tuple[str, dict[str, Any]]] = []
    for rec in _records(mark):
        if rec["name"] in names:
            payload = dict(rec["payload"])
            assert payload.pop("session_id") == sid
            out.append((rec["name"], payload))
    return out


def _refusals(mark: int) -> list[tuple[str, int]]:
    """Each API_REFUSED since `mark` as (area, status). The `cause` (handler and line) is not pinned."""
    return [
        (r["payload"]["area"], r["payload"]["status"])
        for r in _records(mark)
        if r["name"] == server.Signal.API_REFUSED
    ]


def _wait_for(condition: Callable[[], bool], what: str, seconds: float = 10.0) -> None:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.02)
    raise AssertionError(f"never happened: {what}")


# ------------------------------------------------------------- the daemon


@dataclass
class Daemon:
    """One served console, one session on the fixture repository workspace."""

    app: server.App
    base: str
    sid: str
    ws: Path

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"

    def get(self, rest: str, **kw: Any) -> tuple[int, Any]:
        return call("GET", self.url(rest), **kw)

    def put(self, rest: str, body: object, **kw: Any) -> tuple[int, Any]:
        return call("PUT", self.url(rest), body, **kw)

    def post(self, rest: str, body: object, **kw: Any) -> tuple[int, Any]:
        return call("POST", self.url(rest), body, **kw)


def _session(base: str, ws: Path, **extra: object) -> str:
    status, body = call(
        "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws), **extra}
    )
    assert status == 200, body
    return str(body["session_id"])


@pytest.fixture
def daemon(app: server.App, tmp_path: Path) -> Iterator[Daemon]:
    ws = build_repo_workspace(tmp_path / "ws", tmp_path / "outside")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        yield Daemon(app, base, _session(base, ws), ws)


def _tree(ws: Path) -> dict[str, bytes]:
    """Every file under `ws` outside `.git`, by path, as bytes: what a refused request must leave as it was."""
    return {
        p.relative_to(ws).as_posix(): p.read_bytes()
        for p in sorted(ws.rglob("*"))
        if p.is_file() and ".git" not in p.relative_to(ws).parts
    }


# ------------------------------------------------------------------ /files


def test_files_lists_a_folder_directories_first_links_as_links(daemon: Daemon) -> None:
    mark = _mark()
    status, root = daemon.get("files")
    assert status == 200
    assert root["dir"] == ""
    # Directories first, then the rest, each group by lower-cased name; the link is listed, not followed;
    # ignored files and folders are listed too (the walk-based routes hide them, this one does not).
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
    assert _events(mark, daemon.sid, server.Signal.FILES_LISTED) == [
        (server.Signal.FILES_LISTED, {"entries": 12}),
        (server.Signal.FILES_LISTED, {"entries": 2}),
        (server.Signal.FILES_LISTED, {"entries": 1}),
    ]


def test_files_refuses_what_is_not_a_folder_inside_the_workspace(daemon: Daemon) -> None:
    mark = _mark()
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
    assert _refusals(mark) == [(FILES, code) for _, code, _ in cases]
    assert _events(mark, daemon.sid, server.Signal.FILES_LISTED) == []


def test_a_session_unknown_or_without_its_folder_has_no_files(
    app: server.App, tmp_path: Path
) -> None:
    ws = build_plain_workspace(tmp_path / "gone")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = _session(base, ws, make_repository=False)
        mark = _mark()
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
    # The files routes refuse under `files`; `/lines` and `/bytes` are in no area of the table, so `session`.
    assert _refusals(mark) == [(FILES, 404)] * 9 + [(SESSION, 404)] * 2 + [(FILES, 404)] * 2


def test_a_folder_the_server_cannot_read_is_a_500_that_names_the_error(daemon: Daemon) -> None:
    if os.geteuid() == 0:
        pytest.skip("root reads every folder")
    locked = daemon.ws.resolve() / "locked"
    locked.mkdir()
    locked.chmod(0)
    mark = _mark()
    try:
        status, body = daemon.get("files?dir=locked")
    finally:
        locked.chmod(0o700)
    assert status == 500
    assert body == {"error": f"PermissionError: [Errno 13] Permission denied: {str(locked)!r}"}
    faults = [r["payload"] for r in _records(mark) if r["name"] == server.Signal.SERVER_FAULTED]
    assert faults == [{"area": FILES, "error_type": "PermissionError", "where": "workspace_list"}]
    assert _refusals(mark) == [(FILES, 500)]


# ------------------------------------------------------------------- /file


def test_file_reads_text_with_its_facts_and_its_encoding(daemon: Daemon) -> None:
    mark = _mark()
    readme = COMMITTED["README.md"]
    assert daemon.get("file?path=README.md") == (
        200,
        {
            "path": "README.md",
            "size": len(readme),
            "modified": FIXED_MTIME,
            "sha256": _sha(readme),
            "encoding": "utf-8",
            "line_endings": "lf",
            "text": readme.decode(),
            "read_only": False,
        },
    )
    status, latin = daemon.get("file?path=latin.txt")
    assert (status, latin["encoding"], latin["text"], latin["read_only"]) == (
        200,
        "latin-1",
        "café\n",
        False,
    )
    status, wide = daemon.get("file?path=utf16.txt")
    assert (status, wide["encoding"], wide["text"], wide["size"]) == (200, "utf-16", "hi\n", 8)
    status, nested = daemon.get("file?path=src/deep/nested/util.py")
    assert (status, nested["path"], nested["line_endings"]) == (
        200,
        "src/deep/nested/util.py",
        "lf",
    )
    status, changed = daemon.get(f"file?path={CHANGED_FILE}")
    assert (status, changed["text"]) == (200, CHANGED_TEXT), (
        "the working-tree text, not the commit's"
    )
    status, ignored = daemon.get("file?path=debug.log")
    assert (status, ignored["text"]) == (200, IGNORED["debug.log"].decode()), (
        "ignored files read too"
    )
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILE_READ)] == [
        {"bytes": len(readme), "encoding": FileReadEncoding.UTF8},
        {"bytes": 5, "encoding": FileReadEncoding.LATIN1},
        {"bytes": 8, "encoding": FileReadEncoding.UTF16},
        {
            "bytes": len(COMMITTED["src/deep/nested/util.py"]),
            "encoding": FileReadEncoding.UTF8,
        },
        {"bytes": len(CHANGED_TEXT), "encoding": FileReadEncoding.UTF8},
        {"bytes": len(IGNORED["debug.log"]), "encoding": FileReadEncoding.UTF8},
    ]


def test_file_names_a_file_with_a_nul_byte_binary_and_gives_it_as_latin_1_on_request(
    daemon: Daemon,
) -> None:
    mark = _mark()
    pic = COMMITTED["data/pic.bin"]
    facts = {
        "path": "data/pic.bin",
        "size": 260,
        "modified": FIXED_MTIME,
        "sha256": _sha(pic),
        "encoding": "binary",
        "line_endings": None,
    }
    assert daemon.get("file?path=data/pic.bin") == (
        200,
        {**facts, "text": None, "read_only": True},
    )
    # `as=latin-1` is the editor's text form of a file that is not text: one character a byte, editable.
    assert daemon.get("file?path=data/pic.bin&as=latin-1") == (
        200,
        {**facts, "text": pic.decode("latin-1"), "read_only": False},
    )
    assert daemon.get("file?path=README.md&as=latin-1")[1]["encoding"] == "utf-8"
    assert [e["encoding"] for _, e in _events(mark, daemon.sid, server.Signal.FILE_READ)] == [
        FileReadEncoding.BINARY,
        FileReadEncoding.BINARY,
        FileReadEncoding.UTF8,
    ]


def test_file_refuses_a_path_that_is_not_a_file_inside_the_workspace(daemon: Daemon) -> None:
    mark = _mark()
    cases = [
        ("file?path=nope.txt", 404, "'nope.txt' is not a file in the workspace"),
        ("file?path=src", 404, "'src' is not a file in the workspace"),
        ("file", 404, "'' is not a file in the workspace"),
        (
            "file?path=../outside/secret.txt",
            400,
            "'../outside/secret.txt' resolves outside the workspace",
        ),
        (
            "file?path=link_out/secret.txt",
            400,
            "'link_out/secret.txt' resolves outside the workspace",
        ),
        ("file?path=/etc/passwd", 400, "not a path inside the workspace: '/etc/passwd'"),
        ("file?path=a%00b", 400, "not a path inside the workspace: 'a\\x00b'"),
    ]
    for query, code, message in cases:
        assert daemon.get(query) == (code, {"error": message}), query
    assert _refusals(mark) == [(FILES, code) for _, code, _ in cases]
    assert _events(mark, daemon.sid, server.Signal.FILE_READ) == []


# -------------------------------------------------------------- PUT /file


def test_put_file_writes_after_it_goes_on_the_record(daemon: Daemon) -> None:
    status, body = call("POST", daemon.url("turn"), {"text": "hello"})
    assert status == 200, body
    mark = _mark()
    readme = COMMITTED["README.md"]
    status, out = daemon.put(
        "file?path=README.md", {"text": "# Changed\n", "base_sha256": _sha(readme)}
    )
    assert status == 200
    assert out["seq"] is not None
    assert out == {
        "path": "README.md",
        "size": 10,
        "sha256": _sha(b"# Changed\n"),
        "written": server.FileWrittenWritten.AT_REST,
        "seq": out["seq"],
    }
    status, made = daemon.put("file?path=src/new.py", {"text": "x = 1\n"})
    assert (status, made["path"], made["size"], made["written"]) == (
        200,
        "src/new.py",
        6,
        server.FileWrittenWritten.AT_REST,
    )
    assert (daemon.ws / "README.md").read_text() == "# Changed\n"
    assert (daemon.ws / "src" / "new.py").read_text() == "x = 1\n"
    entries = [
        e
        for e in read_record(daemon.app.registry.get(daemon.sid).record_root)  # type: ignore[union-attr]
        if e["kind"] == "FileWritten"
    ]
    assert [
        (e["seq"], e["payload"]["path"], e["payload"]["old_text"], e["payload"]["new_text"])
        for e in entries
    ] == [
        (out["seq"], "README.md", readme.decode(), "# Changed\n"),
        (made["seq"], "src/new.py", None, "x = 1\n"),
    ]
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILE_WRITTEN)] == [
        {
            "bytes": 10,
            "created": False,
            "written": server.FileWrittenWritten.AT_REST,
            "seq": out["seq"],
            "encoding": FileWrittenEncoding.UTF8,
        },
        {
            "bytes": 6,
            "created": True,
            "written": server.FileWrittenWritten.AT_REST,
            "seq": made["seq"],
            "encoding": FileWrittenEncoding.UTF8,
        },
    ]
    assert not [p for p in daemon.ws.rglob(".substrate-write-*")], "the temporary file is gone"


def test_put_file_on_a_session_with_no_record_yet_writes_off_the_record(daemon: Daemon) -> None:
    mark = _mark()
    status, out = daemon.put("file?path=README.md", {"text": "off\n"})
    assert (status, out) == (
        200,
        {
            "path": "README.md",
            "size": 4,
            "sha256": _sha(b"off\n"),
            "written": server.FileWrittenWritten.OFF_RECORD,
            "seq": None,
        },
    )
    assert (daemon.ws / "README.md").read_bytes() == b"off\n"
    assert _events(mark, daemon.sid, server.Signal.FILE_WRITTEN) == [
        (
            server.Signal.FILE_WRITTEN,
            {
                "bytes": 4,
                "created": False,
                "written": server.FileWrittenWritten.OFF_RECORD,
                "seq": None,
                "encoding": FileWrittenEncoding.UTF8,
            },
        )
    ]


def test_put_file_writes_in_the_encoding_named_and_a_binary_file_back_byte_for_byte(
    daemon: Daemon,
) -> None:
    mark = _mark()
    ws = daemon.ws
    pic = COMMITTED["data/pic.bin"]
    status, bom = daemon.put("file?path=bom.txt", {"text": "é", "encoding": "utf-8-bom"})
    assert (status, bom["size"], bom["sha256"]) == (200, 5, _sha(b"\xef\xbb\xbf\xc3\xa9"))
    assert (ws / "bom.txt").read_bytes() == b"\xef\xbb\xbf\xc3\xa9"
    status, wide = daemon.put("file?path=wide.txt", {"text": "hi", "encoding": "utf-16"})
    assert (status, wide["size"]) == (200, 6)
    assert (ws / "wide.txt").read_bytes() == b"\xff\xfe" + "hi".encode("utf-16-le")
    # An existing UTF-16 file keeps its byte order when it is written again.
    (ws / "be.txt").write_bytes(b"\xfe\xff" + "ab".encode("utf-16-be"))
    status, be = daemon.put(
        "file?path=be.txt",
        {"text": "cd", "encoding": "utf-16", "base_sha256": _sha((ws / "be.txt").read_bytes())},
    )
    assert status == 200
    assert (ws / "be.txt").read_bytes() == b"\xfe\xff" + "cd".encode("utf-16-be")
    status, back = daemon.put(
        "file?path=data/pic.bin",
        {"text": pic.decode("latin-1"), "encoding": "latin-1", "base_sha256": _sha(pic)},
    )
    assert (status, back["sha256"], back["size"]) == (200, _sha(pic), 260)
    assert (ws / "data" / "pic.bin").read_bytes() == pic
    status, fresh = daemon.put("file?path=plain.txt", {"text": "abc", "encoding": "latin-1"})
    assert status == 200 and fresh["size"] == 3
    assert [e["encoding"] for _, e in _events(mark, daemon.sid, server.Signal.FILE_WRITTEN)] == [
        FileWrittenEncoding.UTF8_BOM,
        FileWrittenEncoding.UTF16,
        FileWrittenEncoding.UTF16,
        FileWrittenEncoding.BYTES,
        FileWrittenEncoding.LATIN1,
    ]


def test_put_file_refuses_and_leaves_every_file_as_it_was(daemon: Daemon) -> None:
    before = _tree(daemon.ws)
    mark = _mark()
    stale = "0" * 64
    cases: list[tuple[str, object, int, str]] = [
        ("README.md", {"x": 1}, 400, "body needs `text`, a string"),
        ("README.md", {"text": 5}, 400, "body needs `text`, a string"),
        (
            "README.md",
            {"text": "a", "encoding": "ascii"},
            400,
            "encoding must be one of utf-8, utf-8-bom, utf-16, latin-1",
        ),
        (
            "README.md",
            {"text": "a", "base_sha256": stale},
            409,
            "'README.md' changed since it was read",
        ),
        ("latin.txt", {"text": "a"}, 409, "'latin.txt' is not utf-8 text"),
        ("data/pic.bin", {"text": "a"}, 409, "'data/pic.bin' is not utf-8 text"),
        ("src", {"text": "a"}, 400, "'src' is a folder"),
        ("zz/q.txt", {"text": "a"}, 404, "no folder for 'zz/q.txt' in the workspace"),
        ("../q.txt", {"text": "a"}, 400, "'../q.txt' resolves outside the workspace"),
        ("link_out/q.txt", {"text": "a"}, 400, "'link_out/q.txt' resolves outside the workspace"),
        ("/q.txt", {"text": "a"}, 400, "not a path inside the workspace: '/q.txt'"),
        (
            "new.txt",
            {"text": "€", "encoding": "latin-1"},
            400,
            "the text has a character latin-1 cannot hold: ordinal not in range(256)",
        ),
    ]
    for rel, body, code, message in cases:
        assert daemon.put(f"file?path={rel}", body) == (code, {"error": message}), (rel, body)
    # A body that is not JSON.
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen

    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("file?path=README.md"), data=b"not json", method="PUT"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
        assert json.loads(caught.value.read()) == {"error": BAD_JSON}
    assert _tree(daemon.ws) == before
    assert not list(daemon.ws.rglob(".substrate-write-*"))
    assert _refusals(mark) == [(FILES, code) for _, _, code, _ in cases] + [(FILES, 400)]
    assert _events(mark, daemon.sid, server.Signal.FILE_WRITTEN) == []


def test_put_file_takes_a_body_of_any_size_where_every_other_route_stops_at_4_mib(
    daemon: Daemon,
) -> None:
    text = "x" * (4 * 1024 * 1024 + 10)
    status, out = daemon.put("file?path=big.txt", {"text": text})
    assert (status, out["size"], out["sha256"]) == (200, len(text), _sha(text.encode()))
    assert (daemon.ws / "big.txt").read_text() == text


# ------------------------------------------------------------ /files/list


def test_files_list_is_the_search_walk_without_the_ignored_and_the_skipped(daemon: Daemon) -> None:
    mark = _mark()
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
    assert _events(mark, daemon.sid, server.Signal.FILES_LISTED_ALL) == [
        (server.Signal.FILES_LISTED_ALL, {"files": 8, "truncated": False, "unreadable": 0})
    ]


# ------------------------------------------------------------ /files/find


def test_files_find_matches_names_of_files_and_folders(daemon: Daemon) -> None:
    mark = _mark()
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
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILES_FOUND)] == [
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


# ----------------------------------------------------------------- /lines


def test_lines_reads_a_range_of_a_text_file_at_any_size(daemon: Daemon) -> None:
    mark = _mark()
    size = len(COMMITTED["big_lines.txt"])
    head = {"size": size, "encoding": "utf-8", "codec": "utf-8", "total": 2501}
    assert daemon.get("lines?path=big_lines.txt&from=2&count=3") == (
        200,
        {
            **head,
            "from": 2,
            "lines": [{"text": f"line {n}", "more": 0} for n in (3, 4, 5)],
        },
    )
    status, page = daemon.get("lines?path=big_lines.txt&count=5000")
    assert status == 200
    assert (page["from"], len(page["lines"]), page["lines"][-1]) == (
        0,
        2000,
        {"text": "line 2000", "more": 0},
    ), "a request is cut at LINES_MAX lines"
    status, past = daemon.get("lines?path=big_lines.txt&from=9999")
    assert (status, past["from"], past["lines"]) == (200, 2501, []), (
        "a start past the end is the end"
    )
    status, latin = daemon.get("lines?path=latin.txt")
    assert (status, latin["encoding"], latin["codec"], latin["total"], latin["lines"]) == (
        200,
        "latin-1",
        "latin-1",
        2,
        [{"text": "café", "more": 0}, {"text": "", "more": 0}],
    )
    status, wide = daemon.get("lines?path=utf16.txt")
    assert (status, wide["encoding"], wide["codec"], wide["lines"]) == (
        200,
        "utf-16",
        "utf-16-le",
        [{"text": "hi", "more": 0}, {"text": "", "more": 0}],
    )
    status, binary = daemon.get("lines?path=data/pic.bin&count=1")
    assert (status, binary["encoding"], binary["total"], len(binary["lines"])) == (
        200,
        "latin-1",
        2,
        1,
    )
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILE_LINES_READ)] == [
        {"from": 2, "count": 3},
        {"from": 0, "count": 2000},
        {"from": 2501, "count": 0},
        {"from": 0, "count": 2},
        {"from": 0, "count": 2},
        {"from": 0, "count": 1},
    ]


def test_lines_sends_a_line_past_64_kib_in_part_and_says_where_the_rest_starts(
    daemon: Daemon,
) -> None:
    (daemon.ws / "long.txt").write_bytes(b"a" * 70_000 + b"\nshort\n")
    status, out = daemon.get("lines?path=long.txt")
    assert status == 200
    assert (out["total"], out["from"]) == (3, 0)
    first, second, third = out["lines"]
    assert first == {"text": "a" * 65_536, "more": 70_000 - 65_536, "rest": 65_536}
    assert (second, third) == ({"text": "short", "more": 0}, {"text": "", "more": 0})


def test_lines_refuses_what_is_not_a_readable_range_of_a_file_in_the_workspace(
    daemon: Daemon,
) -> None:
    mark = _mark()
    cases = [
        ("lines?path=big_lines.txt&from=-1", 400, "from and count must not be negative"),
        ("lines?path=big_lines.txt&count=-1", 400, "from and count must not be negative"),
        ("lines?path=big_lines.txt&from=x", 400, "invalid literal for int() with base 10: 'x'"),
        ("lines?path=nope.txt", 404, "'nope.txt' is not a file in the workspace"),
        ("lines?path=src", 404, "'src' is not a file in the workspace"),
        (
            "lines?path=../outside/secret.txt",
            400,
            "'../outside/secret.txt' resolves outside the workspace",
        ),
    ]
    for query, code, message in cases:
        assert daemon.get(query) == (code, {"error": message}), query
    # `/lines` and `/bytes` are in no area of the refusal table, so they count under `session`.
    assert _refusals(mark) == [(SESSION, code) for _, code, _ in cases]
    assert _events(mark, daemon.sid, server.Signal.FILE_LINES_READ) == []


# ----------------------------------------------------------------- /bytes


def test_bytes_reads_a_slice_as_base64_with_the_files_size(daemon: Daemon) -> None:
    mark = _mark()
    pic = COMMITTED["data/pic.bin"]
    status, out = daemon.get("bytes?path=data/pic.bin&offset=2&length=4")
    assert (status, out) == (
        200,
        {"size": 260, "offset": 2, "length": 4, "data": base64.b64encode(pic[2:6]).decode()},
    )
    assert out["data"] == "Av8AAQ=="
    assert daemon.get("bytes?path=data/pic.bin&offset=0&length=0") == (
        200,
        {"size": 260, "offset": 0, "length": 0, "data": ""},
    )
    status, tail = daemon.get("bytes?path=data/pic.bin&offset=250&length=99")
    assert (status, tail["length"], base64.b64decode(tail["data"])) == (200, 10, pic[250:])
    status, past = daemon.get("bytes?path=data/pic.bin&offset=999&length=5")
    assert (status, past) == (200, {"size": 260, "offset": 999, "length": 0, "data": ""})
    status, whole = daemon.get("bytes?path=README.md")
    assert (status, base64.b64decode(whole["data"])) == (200, COMMITTED["README.md"])
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILE_BYTES_READ)] == [
        {"offset": 2, "length": 4},
        {"offset": 0, "length": 0},
        {"offset": 250, "length": 10},
        {"offset": 999, "length": 0},
        {"offset": 0, "length": len(COMMITTED["README.md"])},
    ]


def test_bytes_sends_at_most_256_kib_a_request(daemon: Daemon) -> None:
    data = bytes(range(256)) * 1200
    (daemon.ws / "big.bin").write_bytes(data)
    status, out = daemon.get("bytes?path=big.bin&offset=100&length=99999999")
    assert status == 200
    assert (out["size"], out["offset"], out["length"]) == (len(data), 100, 256 * 1024)
    assert base64.b64decode(out["data"]) == data[100 : 100 + 256 * 1024]


def test_bytes_refuses_a_negative_range_and_a_path_that_is_not_a_file_in_the_workspace(
    daemon: Daemon,
) -> None:
    mark = _mark()
    cases = [
        ("bytes?path=README.md&offset=-1", 400, "offset and length must not be negative"),
        ("bytes?path=README.md&length=-1", 400, "offset and length must not be negative"),
        ("bytes?path=README.md&offset=x", 400, "invalid literal for int() with base 10: 'x'"),
        ("bytes?path=nope", 404, "'nope' is not a file in the workspace"),
        ("bytes", 404, "'' is not a file in the workspace"),
        (
            "bytes?path=../outside/secret.txt",
            400,
            "'../outside/secret.txt' resolves outside the workspace",
        ),
    ]
    for query, code, message in cases:
        assert daemon.get(query) == (code, {"error": message}), query
    assert _refusals(mark) == [(SESSION, code) for _, code, _ in cases]
    assert _events(mark, daemon.sid, server.Signal.FILE_BYTES_READ) == []


# ------------------------------------------------------------------ /diff


def test_diff_in_a_repository_with_one_change_names_it_and_its_hunks(daemon: Daemon) -> None:
    mark = _mark()
    head = DiffReadBase.HEAD
    assert daemon.get("diff") == (
        200,
        {"base": head, "files": [{"path": CHANGED_FILE, "status": "M"}], "repos": [""]},
    )
    assert daemon.get(f"diff?path={CHANGED_FILE}") == (
        200,
        {
            "base": head,
            "path": CHANGED_FILE,
            "hunks": [
                {
                    "old_start": 2,
                    "old_count": 1,
                    "new_start": 2,
                    "new_count": 1,
                    "lines": ["-    return 1", "+    return 2"],
                }
            ],
        },
    )
    assert daemon.get("diff?path=README.md") == (
        200,
        {"base": head, "path": "README.md", "hunks": []},
    )
    assert daemon.get("diff?path=debug.log") == (
        200,
        {"base": head, "path": "debug.log", "hunks": []},
    ), "an ignored file has no change"
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.DIFF_READ)] == [
        {"base": head, "files": 1},
        {"base": head, "files": 1, "hunks": 1},
        {"base": head, "files": 0, "hunks": 0},
        {"base": head, "files": 0, "hunks": 0},
    ]


def test_diff_marks_a_new_file_added_a_removed_one_deleted_and_reads_the_new_one_as_all_added(
    daemon: Daemon,
) -> None:
    (daemon.ws / "fresh.txt").write_text("new\n")
    (daemon.ws / "README.md").unlink()
    status, out = daemon.get("diff")
    assert status == 200
    assert out["files"] == [
        {"path": "README.md", "status": "D"},
        {"path": "fresh.txt", "status": "A"},
        {"path": CHANGED_FILE, "status": "M"},
    ]
    status, hunks = daemon.get("diff?path=fresh.txt")
    assert (status, hunks["hunks"]) == (
        200,
        [{"old_start": 0, "old_count": 0, "new_start": 1, "new_count": 1, "lines": ["+new"]}],
    )
    assert daemon.get("diff?path=README.md")[1]["hunks"] == [
        {
            "old_start": 1,
            "old_count": 2,
            "new_start": 0,
            "new_count": 0,
            "lines": ["-# Fixture", "-find the needle here"],
        }
    ]


def test_diff_reads_a_hunk_in_the_text_the_editor_shows_when_the_file_is_not_utf_8(
    daemon: Daemon,
) -> None:
    (daemon.ws / "latin.txt").write_bytes(b"caf\xe9!\n")
    status, out = daemon.get("diff?path=latin.txt")
    assert status == 200
    assert out["hunks"] == [
        {
            "old_start": 1,
            "old_count": 1,
            "new_start": 1,
            "new_count": 1,
            "lines": ["-café", "+café!"],
        }
    ]


def test_diff_has_a_base_for_each_shape_of_workspace(app: server.App, tmp_path: Path) -> None:
    uncommitted = build_uncommitted_workspace(tmp_path / "uncommitted")
    plain = build_plain_workspace(tmp_path / "plain")
    several = build_workspace_of_repositories(tmp_path / "several")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        no_commit = _session(base, uncommitted)
        loose = _session(base, plain, make_repository=False)
        repos = _session(base, several, make_repository=False)
        mark = _mark()

        def get(sid: str, rest: str) -> tuple[int, Any]:
            return call("GET", f"{base}/api/session/{sid}/{rest}")

        assert get(no_commit, "diff") == (
            200,
            {"base": DiffReadBase.NO_COMMIT, "files": [], "repos": [""]},
        )
        assert get(no_commit, "diff?path=a.txt") == (
            200,
            {"base": DiffReadBase.NO_COMMIT, "path": "a.txt", "hunks": []},
        )
        assert get(loose, "diff") == (
            200,
            {"base": DiffReadBase.NONE, "files": [], "repos": []},
        )
        assert get(loose, "diff?path=a.txt") == (
            200,
            {"base": DiffReadBase.NONE, "path": "a.txt", "hunks": []},
        )
        assert get(repos, "diff") == (
            200,
            {
                "base": DiffReadBase.REPOSITORIES,
                "files": [{"path": "proj/x.py", "status": "M"}],
                "repos": ["proj"],
            },
        )
        assert get(repos, "diff?path=proj/x.py") == (
            200,
            {
                "base": DiffReadBase.HEAD,
                "path": "proj/x.py",
                "hunks": [
                    {
                        "old_start": 2,
                        "old_count": 1,
                        "new_start": 2,
                        "new_count": 1,
                        "lines": ["-two", "+TWO"],
                    }
                ],
            },
        )
        assert get(repos, "diff?path=loose.txt") == (
            200,
            {"base": DiffReadBase.NONE, "path": "loose.txt", "hunks": []},
        ), "outside every repository nothing is marked"
    assert not (tmp_path / "plain" / ".git").exists()
    assert [(n, p) for n, p in _events_of_any(mark, server.Signal.DIFF_READ)] == [
        (no_commit, {"base": DiffReadBase.NO_COMMIT, "files": 0}),
        (no_commit, {"base": DiffReadBase.NO_COMMIT, "files": 0, "hunks": 0}),
        (loose, {"base": DiffReadBase.NONE, "files": 0}),
        (loose, {"base": DiffReadBase.NONE, "files": 0, "hunks": 0}),
        (repos, {"base": DiffReadBase.REPOSITORIES, "files": 1, "repositories": 1}),
        (repos, {"base": DiffReadBase.HEAD, "files": 1, "hunks": 1}),
        (repos, {"base": DiffReadBase.NONE, "files": 0, "hunks": 0}),
    ]


def _events_of_any(mark: int, name: str) -> list[tuple[str, dict[str, Any]]]:
    """The tags named `name` since `mark` as (session id, payload less the id), across sessions."""
    out = []
    for rec in _records(mark):
        if rec["name"] == name:
            payload = dict(rec["payload"])
            out.append((payload.pop("session_id"), payload))
    return out


def test_diff_refuses_a_path_outside_the_workspace(daemon: Daemon) -> None:
    mark = _mark()
    assert daemon.get("diff?path=../outside/secret.txt") == (
        400,
        {"error": "'../outside/secret.txt' resolves outside the workspace"},
    )
    assert daemon.get("diff?path=/etc/passwd") == (
        400,
        {"error": "not a path inside the workspace: '/etc/passwd'"},
    )
    assert _refusals(mark) == [(FILES, 400), (FILES, 400)]
    assert _events(mark, daemon.sid, server.Signal.DIFF_READ) == []


# ---------------------------------------------------------------- /search

NEEDLE_FILES = [
    {
        "path": "README.md",
        "lines": [{"line": 2, "text": "find the needle here", "ranges": [[9, 15]]}],
    },
    {
        "path": "src/deep/nested/util.py",
        "lines": [
            {"line": 1, "text": "NEEDLE = 1", "ranges": [[0, 6]]},
            {"line": 2, "text": "needles = 2", "ranges": [[0, 6]]},
        ],
    },
]
CASED_FILE = {
    "path": "src/deep/nested/util.py",
    "lines": [{"line": 1, "text": "NEEDLE = 1", "ranges": [[0, 6]]}],
}
NO_MATCH = {
    "names": [],
    "files": [],
    "lines": 0,
    "matches": 0,
    "truncated": False,
    "buffers": 0,
    "unreadable": 0,
}


def _searched(**counts: object) -> dict[str, object]:
    """FILES_SEARCHED's payload less the session: the flags and counts of an answer, no query and no path."""
    return {
        "regex": False,
        "word": False,
        "files": 0,
        "lines": 0,
        "matches": 0,
        "truncated": False,
        "buffers": 0,
        "unreadable": 0,
        "names": 0,
        **counts,
    }


def test_search_finds_text_in_the_walk_not_in_ignored_binary_or_skipped_files(
    daemon: Daemon,
) -> None:
    mark = _mark()
    needle = {**NO_MATCH, "files": NEEDLE_FILES, "lines": 3, "matches": 3}
    assert daemon.get("search?q=needle") == (200, needle)
    # `build/out.js`, `debug.log` and `node_modules/` hold the word and are not in the answer.
    assert daemon.get("search?q=NEEDLE&case=1") == (
        200,
        {**NO_MATCH, "files": [CASED_FILE], "lines": 1, "matches": 1},
    )
    assert daemon.get("search?q=needle&word=1&case=1") == (
        200,
        {**NO_MATCH, "files": NEEDLE_FILES[:1], "lines": 1, "matches": 1},
    )
    assert daemon.get("search?q=needle&include=README*") == (
        200,
        {**NO_MATCH, "files": NEEDLE_FILES[:1], "lines": 1, "matches": 1},
    )
    assert daemon.get("search?q=needle&exclude=src") == (
        200,
        {**NO_MATCH, "files": NEEDLE_FILES[:1], "lines": 1, "matches": 1},
    )
    assert daemon.get("search?q=ne.dle&regex=1") == (200, needle)
    assert daemon.get("search?q=ne.dle") == (200, NO_MATCH), "without `regex` the dot is a dot"
    assert daemon.get("search") == (200, NO_MATCH)
    one = dict(files=1, lines=1, matches=1)
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILES_SEARCHED)] == [
        _searched(files=2, lines=3, matches=3),
        _searched(**one),
        _searched(word=True, **one),
        _searched(**one),
        _searched(**one),
        _searched(regex=True, files=2, lines=3, matches=3),
        _searched(),
        _searched(),
    ]


def test_search_names_the_files_and_folders_whose_path_matches_and_cuts_at_2000_lines(
    daemon: Daemon,
) -> None:
    mark = _mark()
    assert daemon.get("search?q=deep") == (
        200,
        {
            **NO_MATCH,
            "names": [
                {"path": "src/deep", "kind": "dir", "ranges": [[4, 8]]},
                {"path": "src/deep/nested", "kind": "dir", "ranges": [[4, 8]]},
                {"path": "src/deep/nested/util.py", "kind": "file", "ranges": [[4, 8]]},
            ],
        },
    )
    status, many = daemon.get("search?q=line")
    assert status == 200
    assert many["names"] == [{"path": "big_lines.txt", "kind": "file", "ranges": [[4, 8]]}]
    assert (many["lines"], many["matches"], many["truncated"]) == (2000, 2000, True)
    assert [f["path"] for f in many["files"]] == ["big_lines.txt"]
    hits = many["files"][0]["lines"]
    assert (len(hits), hits[0], hits[-1]) == (
        2000,
        {"line": 1, "text": "line 1", "ranges": [[0, 4]]},
        {"line": 2000, "text": "line 2000", "ranges": [[0, 4]]},
    )
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILES_SEARCHED)] == [
        _searched(names=3),
        _searched(files=1, lines=2000, matches=2000, truncated=True, names=1),
    ]


def test_search_refuses_a_query_python_does_not_compile(daemon: Daemon) -> None:
    mark = _mark()
    assert daemon.get("search?q=(&regex=1") == (
        400,
        {"error": "missing ), unterminated subpattern at position 0"},
    )
    assert daemon.post("search", {"q": "(", "regex": True}) == (
        400,
        {"error": "missing ), unterminated subpattern at position 0"},
    )
    assert _refusals(mark) == [(FILES, 400), (FILES, 400)]
    assert _events(mark, daemon.sid, server.Signal.FILES_SEARCHED) == []


def test_post_search_answers_as_get_does_and_searches_the_buffers_it_is_sent(
    daemon: Daemon,
) -> None:
    mark = _mark()
    get_answer = daemon.get("search?q=needle")
    assert daemon.post("search", {"q": "needle"}) == get_answer
    assert daemon.post("search", {"q": "NEEDLE", "case": True}) == (
        200,
        {**NO_MATCH, "files": [CASED_FILE], "lines": 1, "matches": 1},
    )
    assert daemon.get("search?q=NEEDLE&case=1") == daemon.post(
        "search", {"q": "NEEDLE", "case": True}
    )
    assert daemon.post(
        "search", {"q": "needle", "word": True, "case": True, "include": "README*"}
    ) == (
        200,
        {**NO_MATCH, "files": NEEDLE_FILES[:1], "lines": 1, "matches": 1},
    )
    # An unsaved buffer is searched in place of its file; a buffer for a file the walk does not reach is not.
    buffers = {"src/deep/nested/util.py": "OTHER = 9\nOTHER\n", "new.txt": "OTHER"}
    status, out = daemon.post("search", {"q": "OTHER", "buffers": buffers})
    assert (status, out) == (
        200,
        {
            **NO_MATCH,
            "files": [
                {
                    "path": "src/deep/nested/util.py",
                    "lines": [
                        {"line": 1, "text": "OTHER = 9", "ranges": [[0, 5]]},
                        {"line": 2, "text": "OTHER", "ranges": [[0, 5]]},
                    ],
                }
            ],
            "lines": 2,
            "matches": 2,
            "buffers": 1,
        },
    )
    assert daemon.post("search", {}) == (200, NO_MATCH)
    assert daemon.post("search", None) == (200, NO_MATCH)
    one = dict(files=1, lines=1, matches=1)
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILES_SEARCHED)] == [
        _searched(files=2, lines=3, matches=3),  # GET needle
        _searched(files=2, lines=3, matches=3),  # POST needle
        _searched(**one),  # POST NEEDLE with case
        _searched(**one),  # GET NEEDLE with case
        _searched(**one),  # POST NEEDLE with case again, compared with the GET
        _searched(word=True, **one),
        _searched(files=1, lines=2, matches=2, buffers=1),
        _searched(),
        _searched(),
    ]


def test_post_search_refuses_a_body_that_is_not_json_and_one_declared_over_4_mib(
    daemon: Daemon,
) -> None:
    mark = _mark()
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen

    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("search"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert (caught.value.code, json.loads(caught.value.read())) == (400, {"error": BAD_JSON})
    # The size is read from the header and refused before any of the body is: none is sent here.
    url = urlparse(daemon.base)
    for route in ("search", "search/replace"):
        conn = http.client.HTTPConnection(url.hostname, url.port, timeout=10)
        try:
            conn.putrequest("POST", f"/api/session/{daemon.sid}/{route}")
            conn.putheader("Content-Type", "application/json")
            conn.putheader("Content-Length", str(4 * 1024 * 1024 + 1))
            conn.endheaders()
            resp = conn.getresponse()
            assert (resp.status, json.loads(resp.read())) == (
                413,
                {"error": f"request body over {4 * 1024 * 1024} bytes"},
            )
        finally:
            conn.close()
    assert _refusals(mark) == [(FILES, 400), (FILES, 413), (FILES, 413)]


def test_post_search_refusal_of_a_body_that_is_not_json_names_the_function_that_read_it(
    daemon: Daemon,
) -> None:
    mark = _mark()
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen

    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("search"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
    refused = [r["payload"] for r in _records(mark) if r["name"] == server.Signal.API_REFUSED]
    assert len(refused) == 1
    assert re.fullmatch(r"_session_search_posted:\d+", refused[0]["cause"])


# -------------------------------------------------------- /search/replace


def test_search_replace_returns_the_new_text_of_each_file_and_writes_nothing(
    daemon: Daemon,
) -> None:
    mark = _mark()
    before = _tree(daemon.ws)
    readme, util = COMMITTED["README.md"], COMMITTED["src/deep/nested/util.py"]
    in_readme = {
        "path": "README.md",
        "text": "# Fixture\nfind the HAY here\n",
        "before": readme.decode(),
        "sha256": _sha(readme),
        "replaced": 1,
        "buffer": False,
    }
    in_util = {
        "path": "src/deep/nested/util.py",
        "text": "HAY = 1\nHAYs = 2\nOTHER = 3\n",
        "before": util.decode(),
        "sha256": _sha(util),
        "replaced": 2,
        "buffer": False,
    }
    assert daemon.post("search/replace", {"q": "needle", "replace": "HAY"}) == (
        200,
        {"files": [in_readme, in_util], "replaced": 3},
    )
    assert daemon.post(
        "search/replace", {"q": "needle", "replace": "HAY", "path": "README.md"}
    ) == (
        200,
        {"files": [in_readme], "replaced": 1},
    )
    # One match: the `index`-th on `line` of `path`.
    one = {
        "q": "needle",
        "replace": "HAY",
        "path": "src/deep/nested/util.py",
        "line": 2,
        "index": 0,
    }
    assert daemon.post("search/replace", one) == (
        200,
        {
            "files": [
                {
                    **in_util,
                    "text": "NEEDLE = 1\nHAYs = 2\nOTHER = 3\n",
                    "replaced": 1,
                }
            ],
            "replaced": 1,
        },
    )
    # A regex replacement reads `$1`; `case` makes the query match as typed.
    status, rx = daemon.post(
        "search/replace", {"q": "ne(e)dle", "regex": True, "case": True, "replace": "[$1]"}
    )
    assert status == 200
    assert [(f["path"], f["text"], f["replaced"]) for f in rx["files"]] == [
        ("README.md", "# Fixture\nfind the [e] here\n", 1),
        ("src/deep/nested/util.py", "NEEDLE = 1\n[e]s = 2\nOTHER = 3\n", 1),
    ]
    # The editor's unsaved text is replaced in, and the hash is the file on disk's.
    buffered = {"q": "OTHER", "replace": "X", "buffers": {"src/deep/nested/util.py": "OTHER = 9\n"}}
    assert daemon.post("search/replace", buffered) == (
        200,
        {
            "files": [
                {
                    "path": "src/deep/nested/util.py",
                    "text": "X = 9\n",
                    "before": "OTHER = 9\n",
                    "sha256": _sha(util),
                    "replaced": 1,
                    "buffer": True,
                }
            ],
            "replaced": 1,
        },
    )
    assert daemon.post("search/replace", {"q": "x", "replace": "y", "path": "nope.txt"}) == (
        200,
        {"files": [], "replaced": 0},
    )
    assert daemon.post("search/replace", None) == (200, {"files": [], "replaced": 0})
    assert _tree(daemon.ws) == before
    prepared = FilesReplacePreparedScope
    assert [e for _, e in _events(mark, daemon.sid, server.Signal.FILES_REPLACE_PREPARED)] == [
        {"scope": prepared.ALL, "files": 2, "replaced": 3},
        {"scope": prepared.FILE, "files": 1, "replaced": 1},
        {"scope": prepared.ONE, "files": 1, "replaced": 1},
        {"scope": prepared.ALL, "files": 2, "replaced": 2},
        {"scope": prepared.ALL, "files": 1, "replaced": 1},
        {"scope": prepared.FILE, "files": 0, "replaced": 0},
        {"scope": prepared.ALL, "files": 0, "replaced": 0},
    ]


def test_search_replace_refuses_a_query_that_does_not_compile_and_a_path_outside(
    daemon: Daemon,
) -> None:
    mark = _mark()
    assert daemon.post("search/replace", {"q": "(", "regex": True, "replace": "x"}) == (
        400,
        {"error": "missing ), unterminated subpattern at position 0"},
    )
    assert daemon.post("search/replace", {"q": "x", "replace": "y", "path": "../outside"}) == (
        400,
        {"error": "'../outside' resolves outside the workspace"},
    )
    assert daemon.post("search/replace", {"q": "x", "replace": "y", "path": "/etc/passwd"}) == (
        400,
        {"error": "not a path inside the workspace: '/etc/passwd'"},
    )
    assert _refusals(mark) == [(FILES, 400)] * 3
    assert _events(mark, daemon.sid, server.Signal.FILES_REPLACE_PREPARED) == []


# --------------------------------------------------- routing and the guards


def test_the_file_routes_have_one_method_each_and_other_methods_are_refused(daemon: Daemon) -> None:
    mark = _mark()
    sid = daemon.sid
    assert daemon.put("files", {}) == (
        404,
        {"error": f"no put endpoint '/api/session/{sid}/files'"},
    )
    assert daemon.put("search", {}) == (
        404,
        {"error": f"no put endpoint '/api/session/{sid}/search'"},
    )
    assert daemon.post("file?path=README.md", {}) == (
        404,
        {"error": f"no control endpoint '/api/session/{sid}/file'"},
    )
    assert daemon.post("files", {}) == (
        404,
        {"error": f"no control endpoint '/api/session/{sid}/files'"},
    )
    assert call("DELETE", daemon.url("file")) == (
        404,
        {"error": f"no delete endpoint '/api/session/{sid}/file'"},
    )
    assert call("PATCH", daemon.url("file"), {}) == (
        404,
        {"error": f"no patch endpoint '/api/session/{sid}/file'"},
    )
    assert daemon.get("files/nope") == (404, {"error": f"not found: /api/session/{sid}/files/nope"})
    assert _refusals(mark) == [
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (FILES, 404),
        (SESSION, 404),
    ]


def test_the_file_routes_refuse_a_foreign_host_and_a_foreign_origin(daemon: Daemon) -> None:
    before = _tree(daemon.ws)
    mark = _mark()
    foreign_host = {"Host": "evil.example"}
    foreign_origin = {"Origin": "http://evil.example"}
    assert daemon.get("files", headers=foreign_host) == (403, {"error": "unexpected Host header"})
    assert daemon.get("file?path=README.md", headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.put("file?path=README.md", {"text": "evil"}, headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.post("search", {"q": "needle"}, headers=foreign_origin) == (
        403,
        {"error": "cross-origin request refused"},
    )
    assert daemon.post("search/replace", {"q": "a"}, headers=foreign_host) == (
        403,
        {"error": "unexpected Host header"},
    )
    assert _tree(daemon.ws) == before
    assert _refusals(mark) == [(FILES, 403)] * 5


@pytest.mark.parametrize(
    ("path", "area"),
    [
        ("files", FILES),
        ("file", FILES),
        ("files/list", FILES),
        ("files/find", FILES),
        ("files/watch", FILES),
        ("diff", FILES),
        ("search", FILES),
        ("search/replace", FILES),
        ("lines", SESSION),
        ("bytes", SESSION),
    ],
)
def test_each_file_route_belongs_to_the_area_a_refusal_or_a_fault_is_traced_under(
    path: str, area: ApiRefusedArea
) -> None:
    assert api_area(f"/api/session/s_1/{path}") == area


# --------------------------------------------------------------- the watch


def _open_watch(
    base: str, sid: str, timeout: float = 15.0
) -> tuple[http.client.HTTPConnection, Any]:
    url = urlparse(base)
    conn = http.client.HTTPConnection(url.hostname, url.port, timeout=timeout)
    conn.request("GET", f"/api/session/{sid}/files/watch")
    return conn, conn.getresponse()


def _close_watch(conn: http.client.HTTPConnection, resp: Any) -> None:
    """Close the response and the connection: the server sees the hang-up only when the socket is gone."""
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
    """The `changes` of each data event, in order, until `until` holds of everything read; comments skipped."""
    events: list[list[dict[str, str]]] = []
    while not until([c for ev in events for c in ev]):
        line = resp.readline()
        assert line != b"", "the stream ended"
        if line.startswith(b"data: "):
            events.append(json.loads(line[len(b"data: ") :])["changes"])
            assert resp.readline() == b"\n"
    return events


def test_the_watch_streams_ready_then_the_changes_found_every_half_second(daemon: Daemon) -> None:
    mark = _mark()
    conn, resp = _open_watch(daemon.base, daemon.sid)
    try:
        assert resp.status == 200
        assert resp.getheader("Content-Type") == "text/event-stream"
        assert resp.getheader("Cache-Control") == "no-cache"
        assert resp.getheader("X-Accel-Buffering") == "no"
        # Every file the walk reaches counts: the ignored three and the link too, `.git` not.
        assert _read_ready(resp) == {"files": 12, "truncated": False}
        ws, outside = daemon.ws, daemon.ws.parent / "outside"
        # What the watch leaves out first, then what it reports, last `src/app.py`: a poll sees the leftovers
        # in no later event than the last change, so the events read up to it show whether it reported them.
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
        # The last, in the folder the walk reads first: a poll that reports it read the folder after every
        # change above, so the events read up to it hold everything the watch reports of them.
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
    opened = _events(mark, daemon.sid, server.Signal.FILES_WATCH_OPENED)
    assert opened == [(server.Signal.FILES_WATCH_OPENED, {"files": 12, "truncated": False})]
    # A hang-up ends the stream within a poll; FILES_WATCH_CLOSED counts the events it sent.
    _wait_for(
        lambda: bool(_events(mark, daemon.sid, server.Signal.FILES_WATCH_CLOSED)),
        "the watch closed",
    )
    assert _events(mark, daemon.sid, server.Signal.FILES_WATCH_CLOSED) == [
        (server.Signal.FILES_WATCH_CLOSED, {"change_events": len(events)})
    ]


def test_the_watch_walk_stops_at_20000_files_and_says_so(app: server.App, tmp_path: Path) -> None:
    many = tmp_path / "many"
    many.mkdir()
    for n in range(20_001):
        (many / f"f{n:05d}").touch()
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = _session(base, many, make_repository=False)
        mark = _mark()
        conn, resp = _open_watch(base, sid, timeout=30.0)
        try:
            assert resp.status == 200
            assert _read_ready(resp) == {"files": 20_000, "truncated": True}
        finally:
            _close_watch(conn, resp)
        _wait_for(lambda: bool(_events(mark, sid, server.Signal.FILES_WATCH_CLOSED)), "closed")
    assert _events(mark, sid, server.Signal.FILES_WATCH_OPENED) == [
        (server.Signal.FILES_WATCH_OPENED, {"files": 20_000, "truncated": True})
    ]


def test_the_watch_of_a_session_without_its_folder_is_a_404_before_any_stream(
    app: server.App, tmp_path: Path
) -> None:
    ws = build_plain_workspace(tmp_path / "gone")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        sid = _session(base, ws, make_repository=False)
        shutil.rmtree(ws)
        mark = _mark()
        assert call("GET", f"{base}/api/session/{sid}/files/watch") == (
            404,
            {"error": f"the workspace {str(ws)!r} does not exist"},
        )
        assert call("GET", f"{base}/api/session/s_nope/files/watch") == (
            404,
            {"error": "unknown session 's_nope'"},
        )
    assert _refusals(mark) == [(FILES, 404), (FILES, 404)]
    assert _events(mark, sid, server.Signal.FILES_WATCH_OPENED) == []
