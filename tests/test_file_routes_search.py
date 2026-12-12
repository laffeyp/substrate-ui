# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What GET and POST `/search` and `/search/replace` answer today; see `tests/_file_routes.py`."""

from __future__ import annotations

import http.client
import json
import re
from urllib.parse import urlparse

import pytest

from signals_gen import (
    FilesReplacePreparedScope,
    Signal,
)
from fixtures.workspace_builder import (
    COMMITTED,
)

from _file_routes import (
    BAD_JSON,
    FILES,
    Daemon,
    traced_events,
    trace_mark,
    trace_records,
    traced_refusals,
    sha256_hex,
    workspace_files,
)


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
    """FILES_SEARCHED's payload less the session: the flags and counts of an answer, no query and no
    path."""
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
    mark = trace_mark()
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILES_SEARCHED)] == [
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
    mark = trace_mark()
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILES_SEARCHED)] == [
        _searched(names=3),
        _searched(files=1, lines=2000, matches=2000, truncated=True, names=1),
    ]


def test_search_refuses_a_query_python_does_not_compile(daemon: Daemon) -> None:
    mark = trace_mark()
    assert daemon.get("search?q=(&regex=1") == (
        400,
        {"error": "missing ), unterminated subpattern at position 0"},
    )
    assert daemon.post("search", {"q": "(", "regex": True}) == (
        400,
        {"error": "missing ), unterminated subpattern at position 0"},
    )
    assert traced_refusals(mark) == [(FILES, 400), (FILES, 400)]
    assert traced_events(mark, daemon.sid, Signal.FILES_SEARCHED) == []


def test_post_search_answers_as_get_does_and_searches_the_buffers_it_is_sent(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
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
    # An unsaved buffer is searched in place of its file; a buffer for a file the walk does not
    # reach is not.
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILES_SEARCHED)] == [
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
    mark = trace_mark()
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
    assert traced_refusals(mark) == [(FILES, 400), (FILES, 413), (FILES, 413)]


def test_post_search_refusal_of_a_body_that_is_not_json_names_the_function_that_read_it(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
    from urllib.error import HTTPError
    from urllib.request import Request, urlopen

    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("search"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
    refused = [r["payload"] for r in trace_records(mark) if r["name"] == Signal.API_REFUSED]
    assert len(refused) == 1
    assert re.fullmatch(r"session_search_posted:\d+", refused[0]["cause"])


# -------------------------------------------------------- /search/replace


def test_search_replace_returns_the_new_text_of_each_file_and_writes_nothing(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
    before = workspace_files(daemon.ws)
    readme, util = COMMITTED["README.md"], COMMITTED["src/deep/nested/util.py"]
    in_readme = {
        "path": "README.md",
        "text": "# Fixture\nfind the HAY here\n",
        "before": readme.decode(),
        "sha256": sha256_hex(readme),
        "replaced": 1,
        "buffer": False,
    }
    in_util = {
        "path": "src/deep/nested/util.py",
        "text": "HAY = 1\nHAYs = 2\nOTHER = 3\n",
        "before": util.decode(),
        "sha256": sha256_hex(util),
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
                    "sha256": sha256_hex(util),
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
    assert workspace_files(daemon.ws) == before
    prepared = FilesReplacePreparedScope
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILES_REPLACE_PREPARED)] == [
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
    mark = trace_mark()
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
    assert traced_refusals(mark) == [(FILES, 400)] * 3
    assert traced_events(mark, daemon.sid, Signal.FILES_REPLACE_PREPARED) == []
