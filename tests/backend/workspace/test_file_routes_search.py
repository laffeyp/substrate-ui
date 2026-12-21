# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What GET and POST `/search` and `/search/replace` answer today; see
`tests/support/file_routes.py`."""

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

from support.file_routes import BAD_JSON, FILES, Daemon, traced_events, sha256_hex, workspace_files
from support.server_trace import trace_mark, trace_records, traced_refusals
from urllib.error import HTTPError
from urllib.request import Request
from urllib.request import urlopen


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

README, UTIL = COMMITTED["README.md"], COMMITTED["src/deep/nested/util.py"]
IN_README = {
    "path": "README.md",
    "text": "# Fixture\nfind the HAY here\n",
    "before": README.decode(),
    "sha256": sha256_hex(README),
    "replaced": 1,
    "buffer": False,
}
IN_UTIL = {
    "path": "src/deep/nested/util.py",
    "text": "HAY = 1\nHAYs = 2\nOTHER = 3\n",
    "before": UTIL.decode(),
    "sha256": sha256_hex(UTIL),
    "replaced": 2,
    "buffer": False,
}


def _searched(**counts: object) -> dict[str, object]:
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
        _searched(files=2, lines=3, matches=3),
        _searched(files=2, lines=3, matches=3),
        _searched(**one),
        _searched(**one),
        _searched(**one),
        _searched(word=True, **one),
        _searched(files=1, lines=2, matches=2, buffers=1),
        _searched(),
        _searched(),
    ]


def test_post_search_refuses_a_body_that_is_not_json_and_one_declared_over_4_mib(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("search"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert (caught.value.code, json.loads(caught.value.read())) == (400, {"error": BAD_JSON})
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
    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("search"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
    refused = [r["payload"] for r in trace_records(mark) if r["name"] == Signal.API_REFUSED]
    assert len(refused) == 1
    assert re.fullmatch(r"session_search_posted:\d+", refused[0]["cause"])


def _prepared(daemon: Daemon, mark: int) -> list[tuple[str, int, int]]:
    events = traced_events(mark, daemon.sid, Signal.FILES_REPLACE_PREPARED)
    assert all(set(payload) == {"scope", "files", "replaced"} for _, payload in events)
    return [(payload["scope"], payload["files"], payload["replaced"]) for _, payload in events]


def test_search_replace_returns_the_new_text_of_each_file_and_writes_nothing(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
    before = workspace_files(daemon.ws)
    everywhere = {"q": "needle", "replace": "HAY"}
    in_one_file = {**everywhere, "path": "README.md"}
    one_match = {**everywhere, "path": "src/deep/nested/util.py", "line": 2, "index": 0}
    second_line = {**IN_UTIL, "text": "NEEDLE = 1\nHAYs = 2\nOTHER = 3\n", "replaced": 1}
    for request, files, replaced in (
        (everywhere, [IN_README, IN_UTIL], 3),
        (in_one_file, [IN_README], 1),
        (one_match, [second_line], 1),
    ):
        answer = daemon.post("search/replace", request)
        assert answer == (200, {"files": files, "replaced": replaced}), request
    assert workspace_files(daemon.ws) == before
    assert _prepared(daemon, mark) == [
        (FilesReplacePreparedScope.ALL, 2, 3),
        (FilesReplacePreparedScope.FILE, 1, 1),
        (FilesReplacePreparedScope.ONE, 1, 1),
    ]


def test_search_replace_puts_a_group_of_the_pattern_in_the_new_text(daemon: Daemon) -> None:
    mark = trace_mark()
    before = workspace_files(daemon.ws)
    status, answer = daemon.post(
        "search/replace", {"q": "ne(e)dle", "regex": True, "case": True, "replace": "[$1]"}
    )
    assert status == 200
    assert [(file["path"], file["text"], file["replaced"]) for file in answer["files"]] == [
        ("README.md", "# Fixture\nfind the [e] here\n", 1),
        ("src/deep/nested/util.py", "NEEDLE = 1\n[e]s = 2\nOTHER = 3\n", 1),
    ]
    assert workspace_files(daemon.ws) == before
    assert _prepared(daemon, mark) == [(FilesReplacePreparedScope.ALL, 2, 2)]


def test_search_replace_works_from_the_buffer_it_is_sent(daemon: Daemon) -> None:
    mark = trace_mark()
    before = workspace_files(daemon.ws)
    buffers = {"src/deep/nested/util.py": "OTHER = 9\n"}
    answer = daemon.post("search/replace", {"q": "OTHER", "replace": "X", "buffers": buffers})
    from_the_buffer = {
        **IN_UTIL,
        "text": "X = 9\n",
        "before": "OTHER = 9\n",
        "replaced": 1,
        "buffer": True,
    }
    assert answer == (200, {"files": [from_the_buffer], "replaced": 1})
    assert workspace_files(daemon.ws) == before
    assert _prepared(daemon, mark) == [(FilesReplacePreparedScope.ALL, 1, 1)]


def test_search_replace_of_nothing_is_an_empty_answer(daemon: Daemon) -> None:
    mark = trace_mark()
    before = workspace_files(daemon.ws)
    for request in ({"q": "x", "replace": "y", "path": "nope.txt"}, None):
        answer = daemon.post("search/replace", request)
        assert answer == (200, {"files": [], "replaced": 0}), request
    assert workspace_files(daemon.ws) == before
    assert _prepared(daemon, mark) == [
        (FilesReplacePreparedScope.FILE, 0, 0),
        (FilesReplacePreparedScope.ALL, 0, 0),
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
