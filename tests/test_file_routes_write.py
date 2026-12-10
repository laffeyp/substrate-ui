# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `PUT /file` answers today; see `tests/_file_routes.py`."""

from __future__ import annotations

import json

import pytest

from signals_gen import (
    FileWrittenEncoding,
    FileWrittenWritten,
    Signal,
)
from _serving import call
from fixtures.workspace_builder import (
    COMMITTED,
)
from substrate_boundary import read_record

from _file_routes import (
    BAD_JSON,
    FILES,
    Daemon,
    traced_events,
    trace_mark,
    traced_refusals,
    sha256_hex,
    workspace_files,
)


# -------------------------------------------------------------- PUT /file


def test_put_file_writes_after_it_goes_on_the_record(daemon: Daemon) -> None:
    status, body = call("POST", daemon.url("turn"), {"text": "hello"})
    assert status == 200, body
    mark = trace_mark()
    readme = COMMITTED["README.md"]
    status, out = daemon.put(
        "file?path=README.md", {"text": "# Changed\n", "base_sha256": sha256_hex(readme)}
    )
    assert status == 200
    assert out["seq"] is not None
    assert out == {
        "path": "README.md",
        "size": 10,
        "sha256": sha256_hex(b"# Changed\n"),
        "written": FileWrittenWritten.AT_REST,
        "seq": out["seq"],
    }
    status, made = daemon.put("file?path=src/new.py", {"text": "x = 1\n"})
    assert (status, made["path"], made["size"], made["written"]) == (
        200,
        "src/new.py",
        6,
        FileWrittenWritten.AT_REST,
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
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.FILE_WRITTEN)] == [
        {
            "bytes": 10,
            "created": False,
            "written": FileWrittenWritten.AT_REST,
            "seq": out["seq"],
            "encoding": FileWrittenEncoding.UTF8,
        },
        {
            "bytes": 6,
            "created": True,
            "written": FileWrittenWritten.AT_REST,
            "seq": made["seq"],
            "encoding": FileWrittenEncoding.UTF8,
        },
    ]
    assert not [p for p in daemon.ws.rglob(".substrate-write-*")], "the temporary file is gone"


def test_put_file_on_a_session_with_no_record_yet_writes_off_the_record(daemon: Daemon) -> None:
    mark = trace_mark()
    status, out = daemon.put("file?path=README.md", {"text": "off\n"})
    assert (status, out) == (
        200,
        {
            "path": "README.md",
            "size": 4,
            "sha256": sha256_hex(b"off\n"),
            "written": FileWrittenWritten.OFF_RECORD,
            "seq": None,
        },
    )
    assert (daemon.ws / "README.md").read_bytes() == b"off\n"
    assert traced_events(mark, daemon.sid, Signal.FILE_WRITTEN) == [
        (
            Signal.FILE_WRITTEN,
            {
                "bytes": 4,
                "created": False,
                "written": FileWrittenWritten.OFF_RECORD,
                "seq": None,
                "encoding": FileWrittenEncoding.UTF8,
            },
        )
    ]


def test_put_file_writes_in_the_encoding_named_and_a_binary_file_back_byte_for_byte(
    daemon: Daemon,
) -> None:
    mark = trace_mark()
    ws = daemon.ws
    pic = COMMITTED["data/pic.bin"]
    status, bom = daemon.put("file?path=bom.txt", {"text": "é", "encoding": "utf-8-bom"})
    assert (status, bom["size"], bom["sha256"]) == (200, 5, sha256_hex(b"\xef\xbb\xbf\xc3\xa9"))
    assert (ws / "bom.txt").read_bytes() == b"\xef\xbb\xbf\xc3\xa9"
    status, wide = daemon.put("file?path=wide.txt", {"text": "hi", "encoding": "utf-16"})
    assert (status, wide["size"]) == (200, 6)
    assert (ws / "wide.txt").read_bytes() == b"\xff\xfe" + "hi".encode("utf-16-le")
    # An existing UTF-16 file keeps its byte order when it is written again.
    (ws / "be.txt").write_bytes(b"\xfe\xff" + "ab".encode("utf-16-be"))
    status, be = daemon.put(
        "file?path=be.txt",
        {
            "text": "cd",
            "encoding": "utf-16",
            "base_sha256": sha256_hex((ws / "be.txt").read_bytes()),
        },
    )
    assert status == 200
    assert (ws / "be.txt").read_bytes() == b"\xfe\xff" + "cd".encode("utf-16-be")
    status, back = daemon.put(
        "file?path=data/pic.bin",
        {"text": pic.decode("latin-1"), "encoding": "latin-1", "base_sha256": sha256_hex(pic)},
    )
    assert (status, back["sha256"], back["size"]) == (200, sha256_hex(pic), 260)
    assert (ws / "data" / "pic.bin").read_bytes() == pic
    status, fresh = daemon.put("file?path=plain.txt", {"text": "abc", "encoding": "latin-1"})
    assert status == 200 and fresh["size"] == 3
    assert [e["encoding"] for _, e in traced_events(mark, daemon.sid, Signal.FILE_WRITTEN)] == [
        FileWrittenEncoding.UTF8_BOM,
        FileWrittenEncoding.UTF16,
        FileWrittenEncoding.UTF16,
        FileWrittenEncoding.BYTES,
        FileWrittenEncoding.LATIN1,
    ]


def test_put_file_refuses_and_leaves_every_file_as_it_was(daemon: Daemon) -> None:
    before = workspace_files(daemon.ws)
    mark = trace_mark()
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
    assert workspace_files(daemon.ws) == before
    assert not list(daemon.ws.rglob(".substrate-write-*"))
    assert traced_refusals(mark) == [(FILES, code) for _, _, code, _ in cases] + [(FILES, 400)]
    assert traced_events(mark, daemon.sid, Signal.FILE_WRITTEN) == []


def test_put_file_takes_a_body_of_any_size_where_every_other_route_stops_at_4_mib(
    daemon: Daemon,
) -> None:
    text = "x" * (4 * 1024 * 1024 + 10)
    status, out = daemon.put("file?path=big.txt", {"text": text})
    assert (status, out["size"], out["sha256"]) == (200, len(text), sha256_hex(text.encode()))
    assert (daemon.ws / "big.txt").read_text() == text
