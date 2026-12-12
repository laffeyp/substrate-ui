# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/file`, `/lines` and `/bytes` answer today; see `tests/_file_routes.py`."""

from __future__ import annotations

import base64


from signals_gen import (
    FileReadEncoding,
    Signal,
)
from fixtures.workspace_builder import (
    CHANGED_FILE,
    CHANGED_TEXT,
    COMMITTED,
    FIXED_MTIME,
    IGNORED,
)

from _file_routes import (
    FILES,
    SESSION,
    Daemon,
    traced_events,
    trace_mark,
    traced_refusals,
    sha256_hex,
)


# ------------------------------------------------------------------- /file


def test_file_reads_text_with_its_facts_and_its_encoding(daemon: Daemon) -> None:
    mark = trace_mark()
    readme = COMMITTED["README.md"]
    assert daemon.get("file?path=README.md") == (
        200,
        {
            "path": "README.md",
            "size": len(readme),
            "modified": FIXED_MTIME,
            "sha256": sha256_hex(readme),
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILE_READ)] == [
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
    mark = trace_mark()
    pic = COMMITTED["data/pic.bin"]
    facts = {
        "path": "data/pic.bin",
        "size": 260,
        "modified": FIXED_MTIME,
        "sha256": sha256_hex(pic),
        "encoding": "binary",
        "line_endings": None,
    }
    assert daemon.get("file?path=data/pic.bin") == (
        200,
        {**facts, "text": None, "read_only": True},
    )
    # `as=latin-1` is the editor's text form of a file that is not text: one character a byte,
    # editable.
    assert daemon.get("file?path=data/pic.bin&as=latin-1") == (
        200,
        {**facts, "text": pic.decode("latin-1"), "read_only": False},
    )
    assert daemon.get("file?path=README.md&as=latin-1")[1]["encoding"] == "utf-8"
    assert [e["encoding"] for _, e in traced_events(mark, daemon.sid, Signal.FILE_READ)] == [
        FileReadEncoding.BINARY,
        FileReadEncoding.BINARY,
        FileReadEncoding.UTF8,
    ]


def test_file_refuses_a_path_that_is_not_a_file_inside_the_workspace(daemon: Daemon) -> None:
    mark = trace_mark()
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
    assert traced_refusals(mark) == [(FILES, code) for _, code, _ in cases]
    assert traced_events(mark, daemon.sid, Signal.FILE_READ) == []


# ----------------------------------------------------------------- /lines


def test_lines_reads_a_range_of_a_text_file_at_any_size(daemon: Daemon) -> None:
    mark = trace_mark()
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILE_LINES_READ)] == [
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
    mark = trace_mark()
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
    assert traced_refusals(mark) == [(SESSION, code) for _, code, _ in cases]
    assert traced_events(mark, daemon.sid, Signal.FILE_LINES_READ) == []


# ----------------------------------------------------------------- /bytes


def test_bytes_reads_a_slice_as_base64_with_the_files_size(daemon: Daemon) -> None:
    mark = trace_mark()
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILE_BYTES_READ)] == [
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
    mark = trace_mark()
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
    assert traced_refusals(mark) == [(SESSION, code) for _, code, _ in cases]
    assert traced_events(mark, daemon.sid, Signal.FILE_BYTES_READ) == []
